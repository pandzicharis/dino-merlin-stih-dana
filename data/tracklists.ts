/**
 * Pjesme albuma za Zbirku (components/CollectionPanel.tsx) — iz
 * data/listen.json (izdanja s dinomerlin.com), bez obrada i verzija iste
 * pjesme (Indigo, acoustic, remix). Album je pun kad iz svake pjesme stigne
 * bar jedan stih. Ključ = id iz data/albums.ts.
 */
import { audioSlug } from '@/lib/text'

export const TRACKS: Record<string, string[]> = {
  'kokuzna-vremena': ['Daj, nazovi me', 'Duhovi konjaka', 'Jutro u Splitu', 'Kokuzna vremena', 'Ljubav nije paradajz', 'Pričalica', 'Ružan san', 'Svjetla Zagreba', 'U kandžama jastreba'],
  'tesko-meni-sa-tobom': ['Cijela Juga, jedna avlija', "Dođi il' me se prođi", 'E, otkad mi se nisi javila', 'Lažu me', 'Mama, neću da sam živ', 'Ne budi me Seno', "Nek' padaju ćuskije", 'Sibirska', 'Teško meni sa tobom, a još teže bez tebe', 'Uspavanka za Gorana B.'],
  merlin: ['Bez obzira na sve', 'Božić je', 'Dobro veče, tugo', 'Kad ti dođem, nesrećo', 'Lelo', 'Na te mislim, dušo, bez prestanka', 'Niko kao ja', "Samo sam ti ja isti ost'o", 'Sretna Nova', 'Tebi je lako'],
  'nesto-lijepo-treba-da-se-desi': ['Bosnom (svuda) behar probeharao', 'Danas sam OK', "Je l' Sarajevo gdje je nekad bilo", 'Kad zamirišu jorgovani', 'Mjesečina', 'Ne plači mati', 'Nešto lijepo treba da se desi', 'Zar je to sve što imam od tebe'],
  'peta-strana-svijeta': ['Harmonika', 'I ovo prođe', 'Laku noć, moja mala barbiko', 'Pala magla', 'Palidrvce', 'Pogledaj sa prozora', 'Sa mojih usana', 'Šta ti značim ja', 'Učini mi pravu stvar'],
  'moja-bogda-sna': ['Ako me ikada sretneš', 'Da se kući vratim', 'Jedna si jedina', 'Moja bogda sna', 'Mostarska', 'Ostat će istine dvije', 'Poljubih te sinoć', 'Prokletog me Bog stvorio', 'Šta će mi sad ljubav', 'Tamo gdje je sunce', 'Ti i ja', 'Vojnik sreće', 'Zaboravi'],
  fotografija: ['De facto Fato', 'Fotografija', 'Ja potpuno trijezan umirem', 'Kad sve ovo bude jučer', 'Merjema', 'Moja pjesma', 'Ne daj me nikome', 'Nemam ja osamnaest godina', 'Ne zovi me na grijeh', 'Paša moj solidni'],
  sredinom: ['Baška ti', 'Da je tuga snijeg', 'Esma', 'Godinama', 'Halima', 'Hitna', 'Kad si rekla da me voliš', 'Kremen', 'Moj je život Švicarska', 'Putnici', 'Sam', 'Sredinom', 'Sve je laž', 'Umri prije smrti'],
  burek: ['Ako nastaviš ovako', 'Bijelo', 'Burek', 'Kad čovjek voli ženu', 'Majka ruži kćer', 'Mišići', 'Na Vi', 'Sarajevo', 'Subota', 'Supermen', 'Svila', 'Ti si mene', 'Verletzt', 'Želja', 'Zid'],
  ispocetka: ['Dabogda', 'Da šutiš', 'Deset mlađa', 'Drama', 'Grudobolja', 'Hadžija', 'Individualizam', 'Ispočetka', 'Klupko', 'Nedostaješ', 'Otkrit ću ti tajnu', 'Ptica bijela'],
  'hotel-nacional': ['Ako izgovorim ljubav', 'Hotel Nacional', 'Moja mala Židovko', 'Rane', 'Ruža', 'Školjka', 'Sunce', 'Sve dok te bude imalo', 'Sve do medalje', 'Undo', 'Uzmi ovaj dar'],
  mi: ['Briga', 'Dođi', 'Godino vrela', 'Jedan dan, jedna noć', 'Kako da ti kažem', 'Krive karte', 'Mi', 'Mogla si biti...', 'Muškarci', 'Neka bude Đula', 'Ne radujemo se', 'Prvi', 'Rudar', 'Sito', 'Skoro će zima', 'Zauvijek ovako', 'Zbog tebe, femme fatale'],
}

/** naziv bez zagrada, kvačica i znakova: "Bosnom (svuda) behar…" → "bosnombehar…" */
const key = (s: string) => audioSlug(s.replace(/\(.*?\)/g, '').replace(/[ðÐ]/g, 'đ')).replace(/-/g, '')

/** Ista pjesma i kad je naziv u stihu duži ili kraći ("Ti i ja (Sarajevski…)"). */
export function sameSong(a: string, b: string): boolean {
  const x = key(a)
  const y = key(b)
  if (x === y) return true
  const [s, l] = x.length < y.length ? [x, y] : [y, x]
  return s.length >= 6 && l.startsWith(s)
}
