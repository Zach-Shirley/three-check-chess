// THE ONE PLACE THAT PICKS THE GAME. The app, the bot (including its Web Worker) and the saved
// games all play whatever variant is exported here.
import type { Variant } from "../engine";
import { threeCheck } from "./three-check";

export const VARIANT: Variant = threeCheck;
