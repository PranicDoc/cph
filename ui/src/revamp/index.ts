/** The UI revamp switch: the only module that knows whether the revamp is on. */
export { REVAMP_KEY } from "./flag";
export { useRevamp } from "./useRevamp";
export { withRevamp } from "./withRevamp";
export { RevampToggle } from "./RevampToggle";
// The route table is imported by the router directly from "@/revamp/screens", so this barrel stays light.
