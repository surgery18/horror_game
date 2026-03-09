import "./style.css";
import { CorridorGame } from "./game/Game.js";

const root = document.querySelector("#app");
const game = new CorridorGame(root);

window.game = game;
window.advanceTime = (ms) => game.advanceTime(ms);
window.render_game_to_text = () => game.renderGameToText();
