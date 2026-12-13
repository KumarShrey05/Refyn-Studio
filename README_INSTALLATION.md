# Install Refyn Studio 1.1.0

1. Extract `Refyn-Studio-v1.1.0.zip` and open the extracted `Refyn-Studio-v1.1.0` folder. Locate your renamed Refyn Studio 1.0.0 project root (the folder containing `manifest.json` and `package.json`).
2. Apply each operation below, either manually or with GitFlow Automator. Source paths are relative to the extracted folder. Destination paths are relative to the project root. The Automator reads `update-manifest.json` from the package. If its configured project name differs, set it to `Refyn-Studio` before using this package.

| Package source | Operation | Project destination | New directory required |
| --- | --- | --- | --- |
| `manifest.json` | REPLACE | `manifest.json` | No |
| `package.json` | REPLACE | `package.json` | No |
| `vite.config.js` | REPLACE | `vite.config.js` | No |
| `src/components/AppHeader.jsx` | REPLACE | `src/components/AppHeader.jsx` | No |
| `src/content/index.js` | REPLACE | `src/content/index.js` | No |
| `src/services/images.js` | REPLACE | `src/services/images.js` | No |
| `src/sidepanel/main.jsx` | REPLACE | `src/sidepanel/main.jsx` | No |
| `README.md` | REPLACE | `README.md` | No |
| `src/content/applyFile.js` | ADD | `src/content/applyFile.js` | No |
| `src/services/fileTransfer.js` | ADD | `src/services/fileTransfer.js` | No |
| `src/services/fixImage.js` | ADD | `src/services/fixImage.js` | No |
| `src/sidepanel/FixApply.jsx` | ADD | `src/sidepanel/FixApply.jsx` | No |
| `src/sidepanel/PanelHeader.jsx` | ADD | `src/sidepanel/PanelHeader.jsx` | No |
| `README_INSTALLATION.md` | ADD | `README_INSTALLATION.md` | No |
| `README_TECHNICAL.md` | ADD | `README_TECHNICAL.md` | No |
| `README_RELEASE.md` | ADD | `README_RELEASE.md` | No |

3. In the updated project root, use Node.js 20 or newer and run `npm install`, then `npm run build`. Vite writes the unpacked extension to `dist`.
4. Open `chrome://extensions` or `brave://extensions` and enable **Developer mode**. Reload the existing extension if it points to the rebuilt `dist`. For a first install, click **Load unpacked** and select `dist`. Confirm the card shows **Refyn Studio 1.1.0**.
5. Refresh the website tabs you want to inspect. Open Refyn Studio through its toolbar popup or the indicator beside a supported upload field.
