import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
// latin and latin extended only: enough for english, german and turkish
import '@fontsource/familjen-grotesk/latin-600.css';
import '@fontsource/familjen-grotesk/latin-ext-600.css';
import '@fontsource/dm-mono/latin-400.css';
import '@fontsource/dm-mono/latin-ext-400.css';
import '@fontsource/dm-mono/latin-500.css';
import '@fontsource/dm-mono/latin-ext-500.css';
import './theme.css';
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
