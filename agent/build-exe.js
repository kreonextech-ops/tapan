const fs = require('fs');
const { execSync } = require('child_process');
const path = require('path');

const distDir = path.join(__dirname, 'dist');
const exePath = path.join(distDir, 'tapan-tally-agent.exe');

console.log('1. Generating SEA blob...');
execSync('node --experimental-sea-config sea-config.json', { stdio: 'inherit' });

console.log('2. Copying node.exe...');
fs.copyFileSync(process.execPath, exePath);

console.log('3. Injecting SEA blob into tapan-tally-agent.exe...');
execSync(
  `npx --yes postject "${exePath}" NODE_SEA_BLOB "${path.join(distDir, 'sea-prep.blob')}" --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2`,
  { stdio: 'inherit' }
);

console.log('Done! Built:', exePath);
