import { notImplemented } from '@marea/shared';
import { type LogViewComponent, type OpenCatchForm } from '../contracts.ts';

export const LogView: LogViewComponent = () => null;
/** Mounted once by the shell; shows the form when `openCatchForm` is called. */
export const CatchFormHost: LogViewComponent = () => null;
export const openCatchForm: OpenCatchForm = notImplemented('log.openCatchForm');
