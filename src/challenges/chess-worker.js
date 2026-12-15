// Runs the Board Keeper's search off the main thread so the page never freezes while it thinks.
import { bestMove } from './chess-engine.js';
onmessage = e => postMessage(bestMove(e.data, 3));
