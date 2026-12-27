import { register } from '../i18n/translator.ts';
import { homeLaterMessages } from './messages-later.ts';

/** Imported for its effect by the parts that load later. */
register(homeLaterMessages);
