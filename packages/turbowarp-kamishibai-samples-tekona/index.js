import {fileURLToPath} from 'node:url';

export const tekonaPackageRoot = fileURLToPath(new URL('.', import.meta.url));
export const tekonaStoryRoot = fileURLToPath(new URL('./stories/tekona/', import.meta.url));
export const tekonaWorkshopRoot = fileURLToPath(new URL('./resources/tekona-workshop/', import.meta.url));
export const tekonaSoundRoot = fileURLToPath(new URL('./stories/urashima/assets/', import.meta.url));
