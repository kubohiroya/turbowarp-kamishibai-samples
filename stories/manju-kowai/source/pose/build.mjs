import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const modules = path.resolve(process.argv[2] ?? path.join(root, '..', 'node_modules'));
const require = createRequire(path.join(modules, '_manju_resolve.js'));
const tfPackage = require.resolve('@tensorflow/tfjs/package.json');
const tfRequire = createRequire(tfPackage);
const posePackage = process.env.MANJU_POSENET_PACKAGE ?? require.resolve('@tensorflow-models/posenet/package.json');
const tmPackage = require.resolve('@kubohiroya/turbowarp-teachable-machine/package.json');
const poseExports = await import(new URL('./dist/posenet.js', pathToFileURL(tmPackage)));
const modelBase = 'https://kubohiroya.github.io/turbowarp-teachable-machine/';
const modelAssets = poseExports.poseNetBundleManifest.files.map(({path, packagePath, size, sha256}) => ({
  path, url: new URL(packagePath, modelBase).href, size, sha256,
}));
const guideArtwork = {
  Kichi: '02-frights/kichi.png',
  Hachi: '02-frights/hachi.png',
  Kuma: '02-frights/kuma.png',
  Matsu: '03-confession/matsu.png',
};
const guideImages = Object.fromEntries(Object.entries(guideArtwork).map(([actor, artwork]) => {
  const image = new URL('../assets/layers/' + artwork, import.meta.url);
  const bytes = execFileSync('magick', [fileURLToPath(image), '-gravity', 'North',
    '-crop', '100%x74%+0+0', '+repage', '-resize', '240x240>', '-strip', '-quality', '86', 'webp:-']);
  return [actor, 'data:image/webp;base64,' + bytes.toString('base64')];
}));
await require('esbuild').build({
  entryPoints: [path.join(root, 'extension.mjs')],
  outfile: path.join(root, 'extension.bundle.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  minify: true,
  nodePaths: [modules],
  alias: {
    '@tensorflow-models/posenet': path.dirname(posePackage),
    '@tensorflow/tfjs-core': path.dirname(tfRequire.resolve('@tensorflow/tfjs-core/package.json')),
    '@tensorflow/tfjs-converter': path.dirname(tfRequire.resolve('@tensorflow/tfjs-converter/package.json')),
  },
  define: {
    __MANJU_POSENET_ASSETS__: JSON.stringify(modelAssets),
    __MANJU_POSE_GUIDE_IMAGES__: JSON.stringify(guideImages),
    'process.env.NODE_ENV': '"production"',
  },
  banner: {js: '// Name: まんじゅうこわい ポーズ\n// ID: manjupose\n// Description: Optional on-device PoseNet gestures.'},
});
