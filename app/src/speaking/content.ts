import { loadGuessCards, loadRetellingTopics, loadSituations } from "@pronunciation-trainer/core";
import cardsJson from "../../../content/guess-cards.v1.json";
import topicsJson from "../../../content/retelling-topics.v1.json";
import situationsJson from "../../../content/three-ways.v1.json";

export const { situations } = loadSituations(situationsJson);
export const { topics } = loadRetellingTopics(topicsJson);
export const { cards } = loadGuessCards(cardsJson);
