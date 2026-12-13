# skjolber.github.io

Source for **[skjolber.github.io](https://skjolber.github.io/)**, the home page of Thomas Rørvik Skjølberg (skills, projects, experience and contact details) and the host of the project pages of his open source libraries.

The hero is a live [three.js](https://threejs.org/) animation of boxes being packed into a container, inspired by [3d-bin-container-packing](https://github.com/skjolber/3d-bin-container-packing).

## Structure

| Path | What it is |
| --- | --- |
| `index.html` | The page itself: plain HTML, no build step |
| `css/site.css` | Styles |
| `js/site.js` | Navigation, scroll reveals and project filters |
| `js/hero.js` | The three.js hero scene |
| `js/packing.js` | The small packing heuristic behind the hero |
| `js/vendor/three.min.js` | three.js r187 with the `RoundedBoxGeometry` addon, vendored (MIT, see `three.LICENSE`) |
| `llms.txt` | Index of the open source libraries for LLMs |
| `google-play/`, `app/` | Privacy policies for the Android apps |

## Run locally

The hero uses ES modules, which browsers won't load from `file://`, so serve the folder over HTTP:

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Upgrading three.js

`js/vendor/three.min.js` is a single minified ES module built from the npm package. To rebuild it with another version, work in an empty folder:

```sh
npm pack three@0.187.0 && tar xzf three-0.187.0.tgz
cat > entry.js <<'EOF'
export * from 'three';
export { RoundedBoxGeometry } from './package/examples/jsm/geometries/RoundedBoxGeometry.js';
EOF
npx esbuild entry.js --bundle --minify --format=esm \
  --alias:three=./package/build/three.module.js \
  --outfile=three.min.js
```

Copy `three.min.js` and `package/LICENSE` (as `three.LICENSE`) into `js/vendor/`.

## Deployment

GitHub Pages serves `master` directly, so a merge to `master` goes live within a minute or two.
