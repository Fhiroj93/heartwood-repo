import type { Rings } from "../rings/build";
import { grow } from "./grow";

export interface Order {
  id: number;
  name: string;
  rings: Rings;
}

interface Port {
  onmessage: ((event: MessageEvent<Order>) => void) | null;
  postMessage: (message: unknown, transfer: Transferable[]) => void;
}

const port = globalThis as unknown as Port;

port.onmessage = ({ data: { id, name, rings } }) => {
  const wood = grow(name, rings);
  port.postMessage({ id, wood }, [wood.table.buffer]);
};
