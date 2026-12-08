// The SD card installer's page, loaded by the Tauri window in installer/src-tauri.
// It follows the computer's light or dark setting, since the installer has no theme setting.
import { mount } from 'svelte';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '../lib/tokens.css';
import '../app.css';
import '../settings/controls.css';
import { applyTheme } from '../lib/theme.js';
import { tauriBridge } from '../lib/installer.js';
import Installer from './Installer.svelte';

const dark = window.matchMedia('(prefers-color-scheme: dark)');
applyTheme(dark.matches ? 'dark' : 'light', { fade: false });
dark.addEventListener('change', (e) => applyTheme(e.matches ? 'dark' : 'light'));

const bridge = tauriBridge();
const target = document.getElementById('app');
export default bridge
  ? mount(Installer, { target, props: { bridge } })
  : (target.textContent = 'Open this page from the openCal installer app.');
