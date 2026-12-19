# YOLOX-s

Finds the people in a photo for the Studio's Calligraphy cut-out (COCO class 0, "person").

- Model: YOLOX-s from "YOLOX: Exceeding YOLO Series in 2021" (Ge et al., Megvii), https://github.com/Megvii-BaseDetection/YOLOX.
  Licensed under the Apache License 2.0.
- File: `yolox_s.onnx` from the official release 0.1.1rc0, unchanged (renamed `yolox-s.onnx`).
  SHA-256 c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063, 35.9 MB.

Input `images` [1, 3, 640, 640]: the photo letterboxed into the top-left, grey (114) around, BGR, 0–255, unscaled.
Output [1, 8400, 85]: per anchor at strides 8, 16 and 32, the box offsets (x, y, log w, log h), objectness and
80 class scores (both already through a sigmoid). The worker decodes them and keeps people only.
