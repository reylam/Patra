"""Siapkan dataset publik (1 kelas: gerobak) dengan negative sampling COCO val2017.

Menggabungkan dataset dasar (default `_legacy_ref/AI-civision/dataset`) dengan
sampel acak gambar non-PKL (label `.txt` kosong) dari COCO `val2017.zip` agar
model mobile browser tidak mudah false positive terhadap benda indoor/wajah.
"""

from __future__ import annotations

import argparse
import math
import random
import shutil
import tempfile
import urllib.request
import zipfile
from pathlib import Path

COCO_VAL2017_URL = "http://images.cocodataset.org/zips/val2017.zip"
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
SPLITS = ("train", "valid", "test")
DEFAULT_OUTPUT_DIR = Path(__file__).resolve().parent / "dataset_public"
DEFAULT_BASE_DATASET = (
    Path(__file__).resolve().parent.parent / "_legacy_ref" / "AI-civision" / "dataset"
)


def validate_split_ratios(ratios: tuple[float, float, float]) -> tuple[float, float, float]:
    """Validasi rasio pembagian train/valid/test harus 3 bilangan positif berjumlah ~1.0."""
    if len(ratios) != 3:
        raise ValueError(f"split ratios must have 3 values, got {len(ratios)}")
    parsed = tuple(float(r) for r in ratios)
    if any(not math.isfinite(r) or r <= 0.0 for r in parsed):
        raise ValueError(f"split ratios must be positive finite numbers, got {parsed}")
    total = sum(parsed)
    if abs(total - 1.0) > 1e-6:
        raise ValueError(f"split ratios must sum to 1.0, got {total:.6f}")
    return parsed


def allocate_split_counts(total: int, ratios: tuple[float, float, float]) -> dict[str, int]:
    """Hitung jumlah bulat deterministik untuk train/valid/test agar totalnya tepat sama."""
    if total < 0:
        raise ValueError(f"total must be non-negative, got {total}")
    valid_ratios = validate_split_ratios(ratios)
    if total == 0:
        return {"train": 0, "valid": 0, "test": 0}

    raw = [total * r for r in valid_ratios]
    floored = [math.floor(x) for x in raw]
    remainder = total - sum(floored)

    order = sorted(range(3), key=lambda idx: (raw[idx] - floored[idx], -idx), reverse=True)
    for idx in order[:remainder]:
        floored[idx] += 1

    return {"train": floored[0], "valid": floored[1], "test": floored[2]}


def download_file(url: str, dest: Path) -> Path:
    """Unduh file lewat streaming chunk 1 MB ke file sementara `.part` sebelum rename."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    part_path = dest.with_suffix(dest.suffix + ".part")
    chunk_size = 1024 * 1024
    downloaded = 0
    last_reported_mb = -1

    try:
        with urllib.request.urlopen(url) as resp, part_path.open("wb") as fh:
            total_header = resp.headers.get("Content-Length")
            total_bytes = int(total_header) if total_header and total_header.isdigit() else 0
            while True:
                chunk = resp.read(chunk_size)
                if not chunk:
                    break
                fh.write(chunk)
                downloaded += len(chunk)
                mb = downloaded // (1024 * 1024)
                if mb >= last_reported_mb + 25:
                    last_reported_mb = mb
                    if total_bytes > 0:
                        pct = (downloaded / total_bytes) * 100.0
                        print(f"[download] {mb} MB / {total_bytes // (1024 * 1024)} MB ({pct:.1f}%)")
                    else:
                        print(f"[download] {mb} MB...")
        part_path.replace(dest)
    except Exception:
        if part_path.exists():
            part_path.unlink()
        raise

    return dest


def _ensure_split_dirs(output_dir: Path) -> None:
    for split in SPLITS:
        (output_dir / split / "images").mkdir(parents=True, exist_ok=True)
        (output_dir / split / "labels").mkdir(parents=True, exist_ok=True)


def extract_coco_negatives(
    zip_path: Path,
    output_dir: Path,
    count: int = 500,
    seed: int = 42,
    ratios: tuple[float, float, float] = (0.7, 0.2, 0.1),
) -> dict[str, int]:
    """Ekstrak sampel acak gambar negatif dari arsip zip dan buat label `.txt` 0-byte."""
    if not zip_path.exists():
        raise FileNotFoundError(f"COCO zip not found: {zip_path}")
    if count <= 0:
        raise ValueError(f"coco_count must be positive, got {count}")
    valid_ratios = validate_split_ratios(ratios)

    _ensure_split_dirs(output_dir)

    with zipfile.ZipFile(zip_path, "r") as zf:
        members = sorted(
            info.filename
            for info in zf.infolist()
            if not info.is_dir()
            and "__MACOSX/" not in info.filename
            and not Path(info.filename).name.startswith(".")
            and Path(info.filename).suffix.lower() in IMAGE_EXTENSIONS
        )
        if not members:
            raise ValueError(f"No valid images found in archive: {zip_path}")

        sample_count = min(count, len(members))
        chosen = random.Random(seed).sample(members, sample_count)
        allocation = allocate_split_counts(sample_count, valid_ratios)

        cursor = 0
        for split in SPLITS:
            split_count = allocation[split]
            split_members = chosen[cursor : cursor + split_count]
            cursor += split_count
            img_dir = output_dir / split / "images"
            lbl_dir = output_dir / split / "labels"

            for idx, member in enumerate(split_members):
                safe_name = f"coco_neg_{Path(member).name}"
                img_dest = img_dir / safe_name
                if img_dest.exists():
                    stem = Path(safe_name).stem
                    suffix = Path(safe_name).suffix
                    img_dest = img_dir / f"{stem}_{idx}{suffix}"

                with zf.open(member, "r") as src, img_dest.open("wb") as dst:
                    shutil.copyfileobj(src, dst)

                lbl_dest = lbl_dir / f"{img_dest.stem}.txt"
                lbl_dest.write_text("", encoding="utf-8")

    return allocation


def normalize_label_to_single_class(label_text: str) -> str:
    """Normalisasi seluruh baris anotasi YOLO menjadi kelas `0` (gerobak)."""
    lines: list[str] = []
    for raw_line in label_text.splitlines():
        tokens = raw_line.strip().split()
        if not tokens:
            continue
        if len(tokens) < 5:
            raise ValueError(f"Invalid YOLO label line (expected >= 5 tokens): {raw_line!r}")
        lines.append(" ".join(["0", *tokens[1:]]))
    return "\n".join(lines) + ("\n" if lines else "")


def copy_base_dataset(base_dir: Path, output_dir: Path) -> dict[str, dict[str, int]]:
    """Salin gambar & label dari dataset dasar sambil menormalkan kelas menjadi 0."""
    if not base_dir.exists():
        raise FileNotFoundError(f"Base dataset not found: {base_dir}")
    if not (base_dir / "train" / "images").exists():
        raise FileNotFoundError(f"Base dataset missing train/images: {base_dir / 'train' / 'images'}")

    _ensure_split_dirs(output_dir)
    stats: dict[str, dict[str, int]] = {}

    for split in SPLITS:
        src_img_dir = base_dir / split / "images"
        src_lbl_dir = base_dir / split / "labels"
        split_stat = {"images": 0, "positive": 0, "negative": 0}
        if not src_img_dir.exists():
            stats[split] = split_stat
            continue

        dst_img_dir = output_dir / split / "images"
        dst_lbl_dir = output_dir / split / "labels"

        for img_path in sorted(src_img_dir.iterdir()):
            if not img_path.is_file() or img_path.suffix.lower() not in IMAGE_EXTENSIONS:
                continue
            shutil.copy2(img_path, dst_img_dir / img_path.name)

            src_lbl = src_lbl_dir / f"{img_path.stem}.txt"
            normalized = ""
            if src_lbl.exists():
                normalized = normalize_label_to_single_class(src_lbl.read_text(encoding="utf-8"))

            (dst_lbl_dir / f"{img_path.stem}.txt").write_text(normalized, encoding="utf-8")
            split_stat["images"] += 1
            if normalized.strip():
                split_stat["positive"] += 1
            else:
                split_stat["negative"] += 1

        stats[split] = split_stat

    return stats


def write_data_yaml(output_dir: Path) -> Path:
    """Tulis konfigurasi Ultralytics `data.yaml` 1 kelas (`gerobak`)."""
    yaml_path = output_dir / "data.yaml"
    content = (
        "# Tanpa key `path:` agar Ultralytics selalu me-resolve relatif terhadap folder data.yaml ini.\n"
        "train: train/images\n"
        "val: valid/images\n"
        "test: test/images\n\n"
        "nc: 1\n"
        "names: ['gerobak']\n"
    )
    yaml_path.write_text(content, encoding="utf-8")
    return yaml_path


def build_public_dataset(
    output_dir: Path = DEFAULT_OUTPUT_DIR,
    base_dataset: Path = DEFAULT_BASE_DATASET,
    neg_only: bool = False,
    coco_zip: Path | None = None,
    coco_count: int = 500,
    seed: int = 42,
    split_ratios: tuple[float, float, float] = (0.7, 0.2, 0.1),
    keep_zip: bool = False,
    overwrite: bool = False,
) -> dict[str, object]:
    """Bangun dataset publik siap-latih dari base dataset + sampel negatif COCO."""
    valid_ratios = validate_split_ratios(split_ratios)
    if coco_count <= 0:
        raise ValueError(f"coco_count must be positive, got {coco_count}")

    if output_dir.exists() and any(output_dir.iterdir()):
        if not overwrite:
            raise FileExistsError(
                f"Output directory is not empty: {output_dir} (pass --overwrite to replace)"
            )
        shutil.rmtree(output_dir)

    if not neg_only and not base_dataset.exists():
        raise FileNotFoundError(f"Base dataset not found: {base_dataset}")
    if coco_zip is not None and not coco_zip.exists():
        raise FileNotFoundError(f"COCO zip not found: {coco_zip}")

    output_dir.mkdir(parents=True, exist_ok=True)
    _ensure_split_dirs(output_dir)

    base_stats: dict[str, dict[str, int]] = {
        split: {"images": 0, "positive": 0, "negative": 0} for split in SPLITS
    }
    if not neg_only:
        base_stats = copy_base_dataset(base_dataset, output_dir)

    downloaded_temp_dir: tempfile.TemporaryDirectory[str] | None = None
    try:
        if coco_zip is None:
            if keep_zip:
                active_zip = output_dir.parent / "val2017.zip"
            else:
                downloaded_temp_dir = tempfile.TemporaryDirectory(prefix="patra_coco_")
                active_zip = Path(downloaded_temp_dir.name) / "val2017.zip"
            if not active_zip.exists():
                print(f"Downloading {COCO_VAL2017_URL} -> {active_zip}")
                download_file(COCO_VAL2017_URL, active_zip)
        else:
            active_zip = coco_zip

        coco_counts = extract_coco_negatives(
            zip_path=active_zip,
            output_dir=output_dir,
            count=coco_count,
            seed=seed,
            ratios=valid_ratios,
        )
    finally:
        if downloaded_temp_dir is not None:
            downloaded_temp_dir.cleanup()

    yaml_path = write_data_yaml(output_dir)
    return {
        "output_dir": str(output_dir),
        "data_yaml": str(yaml_path),
        "neg_only": neg_only,
        "base": base_stats,
        "coco_negatives": coco_counts,
        "total_images": sum(base_stats[s]["images"] + coco_counts[s] for s in SPLITS),
    }


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Bangun dataset publik 1 kelas (gerobak) dengan negative sampling COCO val2017."
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT_DIR,
        help=f"Direktori output dataset (default: {DEFAULT_OUTPUT_DIR})",
    )
    parser.add_argument(
        "--base-dataset",
        type=Path,
        default=DEFAULT_BASE_DATASET,
        help=f"Direktori dataset positif dasar (default: {DEFAULT_BASE_DATASET})",
    )
    parser.add_argument(
        "--neg-only",
        action="store_true",
        help="Lewati base dataset, hanya buat gambar negatif COCO.",
    )
    parser.add_argument(
        "--coco-zip",
        type=Path,
        default=None,
        help="Path lokal ke val2017.zip (jika kosong, unduh otomatis dari situs COCO).",
    )
    parser.add_argument(
        "--coco-count",
        type=int,
        default=500,
        help="Jumlah gambar negatif acak dari COCO (default: 500).",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=42,
        help="Random seed untuk sampling deterministik (default: 42).",
    )
    parser.add_argument(
        "--split-ratios",
        type=float,
        nargs=3,
        default=(0.7, 0.2, 0.1),
        metavar=("TRAIN", "VALID", "TEST"),
        help="Rasio split train valid test (default: 0.7 0.2 0.1).",
    )
    parser.add_argument(
        "--keep-zip",
        action="store_true",
        help="Simpan file val2017.zip hasil unduhan di parent direktori output.",
    )
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Timpa isi direktori output jika sudah ada.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv)
    summary = build_public_dataset(
        output_dir=args.output,
        base_dataset=args.base_dataset,
        neg_only=args.neg_only,
        coco_zip=args.coco_zip,
        coco_count=args.coco_count,
        seed=args.seed,
        split_ratios=tuple(args.split_ratios),
        keep_zip=args.keep_zip,
        overwrite=args.overwrite,
    )
    print(f"Dataset siap di: {summary['output_dir']}")
    print(f"data.yaml: {summary['data_yaml']}")
    print(f"Base stats: {summary['base']}")
    print(f"COCO negatives: {summary['coco_negatives']}")
    print(f"Total images: {summary['total_images']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
