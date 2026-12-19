# ISNet (general use), compressed

Subject cut-out for the Studio's Calligraphy style.

- Model: IS-Net "general use" from "Highly Accurate Dichotomous Image Segmentation" (Qin et al., ECCV 2022),
  https://github.com/xuebinqin/DIS. Licensed under the Apache License 2.0.
- ONNX export taken from https://huggingface.co/BritishWerewolf/IS-Net (Apache 2.0).
- Changed for FA1N: only the final `output_image` output is kept, and every convolution's weights are
  stored as 8-bit integers (per output channel, symmetric) behind a DequantizeLinear node, so the runtime
  rebuilds full-precision weights when it loads and computes in float, on WebGPU or WebAssembly.
  178.6 MB → 46.7 MB. Masks match the original to within 0.004 on 99 % of pixels.

Input `input_image` [1, 3, 1024, 1024]: RGB in 0–1 minus (0.485, 0.456, 0.406), std 1.
Output `output_image` [1, 1, 1024, 1024]: subject probability 0–1.
