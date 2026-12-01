import { costsWorker } from "./costs.js";

/** The Worker entry exports the handler only: workerd rejects any other export from it. */
export default costsWorker;
