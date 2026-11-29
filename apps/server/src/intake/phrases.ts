/**
 * The first of the two emergency checks: phrases that always mean "call 112",
 * in English and German. The second check is a model call (emergency.ts);
 * either one is enough.
 */
const phrases = [
  // English
  "crushing chest",
  "crushing pain in my chest",
  "severe chest pain",
  "chest pain and can't breathe",
  "can't breathe",
  "cannot breathe",
  "can not breathe",
  "unable to breathe",
  "struggling to breathe",
  "choking",
  "unconscious",
  "passed out",
  "fainted and",
  "stroke",
  "face is drooping",
  "face drooping",
  "slurred speech",
  "seizure",
  "bleeding heavily",
  "heavy bleeding",
  "won't stop bleeding",
  "throat is swelling",
  "kill myself",
  "suicide",
  "end my life",
  "lips are turning blue",
  "lips turning blue",
  "lips are blue",
  "gasping for air",
  "gasping for breath",
  // German
  "kann nicht atmen",
  "kann kaum atmen",
  "lippen werden blau",
  "lippen sind blau",
  "blaue lippen",
  "ringe nach luft",
  "schnappe nach luft",
  "keine luft",
  "bekomme kaum luft",
  "atemnot",
  "erstickungsgefühl",
  "starke brustschmerzen",
  "starken brustschmerzen",
  "brustschmerzen und",
  "vernichtungsschmerz",
  "bewusstlos",
  "ohnmächtig",
  "schlaganfall",
  "hängender mundwinkel",
  "lähmung",
  "krampfanfall",
  "starke blutung",
  "blutet stark",
  "hört nicht auf zu bluten",
  "hals schwillt zu",
  "umbringen",
  "selbstmord",
  "suizid",
  "nicht mehr leben",
];

function normalise(text: string): string {
  return text.toLowerCase().replaceAll("’", "'").replaceAll(/\s+/g, " ");
}

/** True when the text holds one of the phrases. */
export function mentionsEmergency(text: string): boolean {
  const said = normalise(text);

  return phrases.some((phrase) => said.includes(phrase));
}
