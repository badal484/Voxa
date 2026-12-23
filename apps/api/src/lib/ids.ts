import { v7 } from 'uuid';

/** Time-sortable UUID v7 for primary keys. */
export const newId = (): string => v7();
