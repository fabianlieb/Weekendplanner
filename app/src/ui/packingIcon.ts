import type { IconName } from './icons';

/** Symbol for a packing list item, from its words. */
export function packingIcon(item: string): IconName {
  const s = item.toLowerCase();
  const rules: [RegExp, IconName][] = [
    [/lvs/, 'beacon'],
    [/sonde/, 'probe'],
    [/schaufel/, 'shovel'],
    [/schneeschuh/, 'snowshoe'],
    [/helm/, 'helmet'],
    [/brille/, 'goggles'],
    [/handschuh/, 'glove'],
    [/handwärmer/, 'heat'],
    [/jacke|kleidung|wäsche/, 'jacket'],
    [/schuh|gamasch/, 'boot'],
    [/skipass|zahlungs|bargeld|twint/, 'ticket'],
    [/hütte|schlafsack/, 'hut'],
    [/fell/, 'skins'],
    [/harscheisen|steigeisen/, 'crampon'],
    [/\bski|tourenski/, 'ski'],
    [/stöcke/, 'poles'],
    [/stativ/, 'tripod'],
    [/kamera|objektiv/, 'camera'],
    [/akku/, 'battery'],
    [/speicherkarte/, 'card'],
    [/karte|gpx/, 'map'],
    [/handy/, 'phone'],
    [/erste-hilfe|rettungsdecke/, 'firstaid'],
    [/sonnencreme/, 'sun'],
    [/thermos|flasche|trink/, 'bottle'],
    [/proviant|essen|snack/, 'food'],
    [/stirnlampe|lampe/, 'lamp'],
  ];
  return rules.find(([re]) => re.test(s))?.[1] ?? 'dot';
}
