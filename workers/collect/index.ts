import { collect } from "./collect.js";

/** The Worker entry exports the handler only: workerd rejects any other export from it. */
export default collect;
