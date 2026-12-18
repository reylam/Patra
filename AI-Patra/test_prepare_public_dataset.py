"""Unit test untuk AI-Patra/prepare_public_dataset.py."""

from __future__ import annotations

import tempfile
import unittest
import zipfile
from pathlib import Path

from prepare_public_dataset import (
    SPLITS,
    allocate_split_counts,
    build_public_dataset,
    extract_coco_negatives,
    normalize_label_to_single_class,
    validate_split_ratios,
)


def _create_synthetic_base_dataset(root: Path) -> Path:
    base = root / "base_ds"
    for split in SPLITS:
        (base / split / "images").mkdir(parents=True, exist_ok=True)
        (base / split / "labels").mkdir(parents=True, exist_ok=True)

    # Multi-class annotation normalized to class 0 + one empty negative image
    (base / "train" / "images" / "cart_a.jpg").write_bytes(b"fake-jpg-a")
    (base / "train" / "labels" / "cart_a.txt").write_text(
        "3 0.500000 0.500000 0.250000 0.300000\n\n7 0.2 0.3 0.1 0.1\n",
        encoding="utf-8",
    )
    (base / "train" / "images" / "empty_b.png").write_bytes(b"fake-png-b")
    (base / "train" / "labels" / "empty_b.png".replace(".png", ".txt")).write_text(
        "", encoding="utf-8"
    )

    (base / "valid" / "images" / "cart_v.jpg").write_bytes(b"fake-jpg-v")
    (base / "valid" / "labels" / "cart_v.txt").write_text(
        "2 0.4 0.4 0.2 0.2\n", encoding="utf-8"
    )

    (base / "test" / "images" / "cart_t.jpg").write_bytes(b"fake-jpg-t")
    (base / "test" / "labels" / "cart_t.txt").write_text(
        "1 0.6 0.6 0.15 0.15\n", encoding="utf-8"
    )
    return base


def _create_synthetic_coco_zip(zip_path: Path, image_names: list[str]) -> Path:
    with zipfile.ZipFile(zip_path, "w") as zf:
        for idx, name in enumerate(image_names):
            zf.writestr(name, f"coco-bytes-{idx}".encode("utf-8"))
        # Entries that should be ignored
        zf.writestr("val2017/", "")
        zf.writestr("__MACOSX/._ignored.jpg", b"mac-junk")
        zf.writestr("val2017/readme.txt", b"not-an-image")
    return zip_path


class PreparePublicDatasetTests(unittest.TestCase):
    def test_full_build_merges_base_and_coco_70_20_10(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            base_dir = _create_synthetic_base_dataset(root)
            zip_path = _create_synthetic_coco_zip(
                root / "val2017.zip",
                [f"val2017/{i:06d}.jpg" for i in range(20)],
            )
            out_dir = root / "dataset_public"

            summary = build_public_dataset(
                output_dir=out_dir,
                base_dataset=base_dir,
                coco_zip=zip_path,
                coco_count=20,
                seed=123,
            )

            self.assertEqual(summary["coco_negatives"], {"train": 14, "valid": 4, "test": 2})
            self.assertEqual(summary["total_images"], 24)

            # Base labels normalized to class 0
            norm_train = (out_dir / "train" / "labels" / "cart_a.txt").read_text(encoding="utf-8")
            self.assertEqual(
                norm_train,
                "0 0.500000 0.500000 0.250000 0.300000\n0 0.2 0.3 0.1 0.1\n",
            )

            # Every coco_neg_* image has an empty 0-byte label file
            for split, expected_coco in (("train", 14), ("valid", 4), ("test", 2)):
                coco_imgs = sorted((out_dir / split / "images").glob("coco_neg_*"))
                self.assertEqual(len(coco_imgs), expected_coco)
                for img in coco_imgs:
                    lbl = out_dir / split / "labels" / f"{img.stem}.txt"
                    self.assertTrue(lbl.exists())
                    self.assertEqual(lbl.read_text(encoding="utf-8"), "")

            yaml_text = (out_dir / "data.yaml").read_text(encoding="utf-8")
            self.assertFalse(
                any(line.strip().startswith("path:") for line in yaml_text.splitlines())
            )
            self.assertIn("nc: 1", yaml_text)
            self.assertIn("names: ['gerobak']", yaml_text)

    def test_neg_only_and_deterministic_seed(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            zip_path = _create_synthetic_coco_zip(
                root / "val2017.zip",
                [f"val2017/img_{i:03d}.jpg" for i in range(30)],
            )
            out1 = root / "out1"
            out2 = root / "out2"

            build_public_dataset(
                output_dir=out1,
                neg_only=True,
                coco_zip=zip_path,
                coco_count=10,
                seed=99,
            )
            build_public_dataset(
                output_dir=out2,
                neg_only=True,
                coco_zip=zip_path,
                coco_count=10,
                seed=99,
            )

            for split in SPLITS:
                imgs1 = sorted(p.name for p in (out1 / split / "images").iterdir())
                imgs2 = sorted(p.name for p in (out2 / split / "images").iterdir())
                self.assertEqual(imgs1, imgs2)
            self.assertEqual(len(list((out1 / "train" / "images").iterdir())), 7)
            self.assertEqual(len(list((out1 / "valid" / "images").iterdir())), 2)
            self.assertEqual(len(list((out1 / "test" / "images").iterdir())), 1)

    def test_invalid_ratios_and_counts_raise_value_error(self) -> None:
        with self.assertRaises(ValueError):
            validate_split_ratios((0.8, 0.2, 0.2))
        with self.assertRaises(ValueError):
            validate_split_ratios((0.7, 0.3, 0.0))
        with self.assertRaises(ValueError):
            allocate_split_counts(-1, (0.7, 0.2, 0.1))
        with self.assertRaises(ValueError):
            normalize_label_to_single_class("0 0.5 0.5")

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            zip_path = _create_synthetic_coco_zip(root / "val2017.zip", ["val2017/a.jpg"])
            with self.assertRaises(ValueError):
                extract_coco_negatives(zip_path, root / "out", count=0)

    def test_empty_zip_raises_and_zip_slip_is_flattened(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            empty_zip = _create_synthetic_coco_zip(root / "empty.zip", [])
            with self.assertRaises(ValueError):
                extract_coco_negatives(empty_zip, root / "out_empty", count=5)

            slip_zip = _create_synthetic_coco_zip(
                root / "slip.zip",
                ["../../evil.jpg", "nested/dir/normal.jpeg"],
            )
            out_slip = root / "out_slip"
            extract_coco_negatives(slip_zip, out_slip, count=2, seed=7)

            collected = sorted(p.name for p in out_slip.glob("*/images/*"))
            self.assertEqual(collected, ["coco_neg_evil.jpg", "coco_neg_normal.jpeg"])
            self.assertFalse((root / "evil.jpg").exists())
            self.assertFalse((root / "coco_neg_evil.jpg").exists())

    def test_missing_inputs_and_nonempty_output_without_overwrite(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            zip_path = _create_synthetic_coco_zip(root / "val2017.zip", ["val2017/a.jpg"])
            base_dir = _create_synthetic_base_dataset(root)

            with self.assertRaises(FileNotFoundError):
                build_public_dataset(
                    output_dir=root / "o1",
                    base_dataset=base_dir,
                    coco_zip=root / "missing.zip",
                    coco_count=1,
                )
            with self.assertRaises(FileNotFoundError):
                build_public_dataset(
                    output_dir=root / "o2",
                    base_dataset=root / "missing_base",
                    coco_zip=zip_path,
                    coco_count=1,
                )

            existing_out = root / "existing_out"
            existing_out.mkdir()
            (existing_out / "keep.txt").write_text("hi", encoding="utf-8")
            with self.assertRaises(FileExistsError):
                build_public_dataset(
                    output_dir=existing_out,
                    neg_only=True,
                    coco_zip=zip_path,
                    coco_count=1,
                    overwrite=False,
                )

            build_public_dataset(
                output_dir=existing_out,
                neg_only=True,
                coco_zip=zip_path,
                coco_count=1,
                overwrite=True,
            )
            self.assertFalse((existing_out / "keep.txt").exists())


if __name__ == "__main__":
    unittest.main()
