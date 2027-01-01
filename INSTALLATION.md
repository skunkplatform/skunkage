# Installation Guide — `@skunkplatform/skunkage`

## Requirements

- **Node.js:** `>= 18.0.0` (tested on Node.js `v22.14.0`)
- **Module System:** ES Modules (`"type": "module"`)
- **Runtime Dependencies:** None (zero external dependencies)

## Installing Locally

```bash
npm install
```

Or install from a packed tarball in another project:

```bash
npm pack
npm install ./skunkplatform-skunkage-1.0.0.tgz
```

## Optional: Configuring an OCR Provider

Because `@skunkplatform/skunkage` ships with zero external runtime dependencies, extracting text from raw PNG/JPEG/WebP buffers requires supplying an `ocrProvider` function during initialization:

```js
import SkunkAge from '@skunkplatform/skunkage';

SkunkAge.initialize({
  ocrProvider: async (imageBuffer, metadata) => {
    // Call your preferred OCR engine (e.g. Tesseract.js, cloud OCR API, or internal service)
    return { text: '...', confidence: 0.92 };
  },
});
```

If you already perform OCR upstream, pass `{ text, confidence }` directly to `SkunkAge.scan(...)`.

## Running Tests

```bash
npm test
```

## Environment Variables (Optional)

- `SKUNKPLATFORM_API_KEY`: Used by default when `options.context` is passed to `scan`, `estimate`, or `verify` without a custom `platform.authValidator`. Never hardcode this value in source code.
