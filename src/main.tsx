import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
// Latin and Latin Extended only: enough for English, German and Turkish.
import '@fontsource/roboto-slab/latin-500.css';
import '@fontsource/roboto-slab/latin-ext-500.css';
import '@fontsource/roboto-slab/latin-600.css';
import '@fontsource/roboto-slab/latin-ext-600.css';
import '@fontsource/lato/latin-400.css';
import '@fontsource/lato/latin-ext-400.css';
import '@fontsource/lato/latin-400-italic.css';
import '@fontsource/lato/latin-ext-400-italic.css';
import '@fontsource/lato/latin-700.css';
import '@fontsource/lato/latin-ext-700.css';
import './styles.css';
import { App } from './App';
import { init } from './store/state';
import { startSync } from './store/sync';

// Home-screen apps on iOS are not subject to the 7-day storage cap, but asking costs nothing.
void navigator.storage?.persist?.();

registerSW({ immediate: true });

void init().then(() => {
  render(<App />, document.getElementById('app')!);
  void startSync();
});
