// Sends one notification to every device in PUSH_SUBSCRIPTION, to check the setup.
import { LANG, sendPhone } from './common';

const text = {
  en: ['Test', 'If you can read this on the lock screen, alerts will reach you.'],
  de: ['Test', 'Wenn das auf dem Sperrbildschirm steht, kommen die Hinweise an.'],
  tr: ['Deneme', 'Bunu kilit ekranında görüyorsan uyarılar sana ulaşacak.'],
}[LANG];

await sendPhone(`Dresden: ${text[0]}`, text[1]);
