/**
 * Milu Natural Hinglish & Punjabi Transliteration Engine
 * Converts Devanagari (Hindi) and Gurmukhi (Punjabi) to readable, natural Romanized lyrics (Hinglish).
 * Implements proper schwa deletion (no trailing 'a' spam, medial VCaCV schwa dropping),
 * natural vowel mappings, nasalization (anusvara/chandrabindu/tippi/bindi), and addak gemination.
 * Runs 100% locally with zero external network or API calls.
 */

// Common high-frequency lyrical vocabulary lookup for idiomatic Hinglish spelling
const COMMON_HINDI_WORDS = new Map([
  ['में', 'mein'],
  ['मैं', 'mein'],
  ['है', 'hai'],
  ['हैं', 'hain'],
  ['था', 'tha'],
  ['थी', 'thi'],
  ['थे', 'the'],
  ['नहीं', 'nahin'],
  ['नही', 'nahin'],
  ['क्यों', 'kyon'],
  ['क्या', 'kya'],
  ['मुझे', 'mujhe'],
  ['तुझे', 'tujhe'],
  ['उसे', 'use'],
  ['हमें', 'humein'],
  ['तुम्हें', 'tumhein'],
  ['उन्हें', 'unhein'],
  ['मेरा', 'mera'],
  ['मेरी', 'meri'],
  ['मेरे', 'mere'],
  ['तेरा', 'tera'],
  ['तेरी', 'teri'],
  ['तेरे', 'tere'],
  ['और', 'aur'],
  ['जैसे', 'jaise'],
  ['ऐसे', 'aise'],
  ['वैसे', 'waise'],
  ['खुद', 'khud'],
  ['हुए', 'hue'],
  ['हुआ', 'hua'],
  ['हुई', 'hui'],
  ['हो', 'ho'],
  ['होने', 'hone'],
  ['कोई', 'koi'],
  ['भी', 'bhi'],
  ['ही', 'hi'],
  ['जो', 'jo'],
  ['तो', 'to'],
  ['दो', 'do'],
  ['वो', 'woh'],
  ['सो', 'so'],
  ['पे', 'pe'],
  ['पर', 'par'],
  ['से', 'se'],
  ['के', 'ke'],
  ['का', 'ka'],
  ['की', 'ki'],
  ['को', 'ko'],
  ['ये', 'yeh'],
  ['वह', 'woh'],
  ['यह', 'yeh'],
  ['आँखें', 'aankhein'],
  ['आँखों', 'aankhon'],
  ['नींद', 'neend'],
  ['नींदों', 'neendon'],
  ['दिल', 'dil'],
  ['सच', 'sach'],
  ['याद', 'yaad'],
  ['लोग', 'log'],
  ['मोड़', 'mod'],
  ['चढ़', 'chadh'],
  ['धड़कन', 'dhadkan'],
  ['समझना', 'samajhna'],
  ['करते', 'karte'],
  ['सपने', 'sapne'],
  ['लगता', 'lagta'],
  ['सीखूं', 'seekhoon'],
  ['देखूं', 'dekhoon']
])

const COMMON_PUNJABI_WORDS = new Map([
  ['ਵਿੱਚ', 'vich'],
  ['ਨਾਲ', 'naal'],
  ['ਤੇਰੇ', 'tere'],
  ['ਮੇਰੇ', 'mere'],
  ['ਕੋਈ', 'koi'],
  ['ਨਹੀਂ', 'nahin'],
  ['ਨਹੀ', 'nahin'],
  ['ਸੀ', 'si'],
  ['ਹੈ', 'hai'],
  ['ਨੇ', 'ne'],
  ['ਤੇ', 'te'],
  ['ਗੱਲ', 'gall'],
  ['ਸੱਚ', 'sach'],
  ['ਦਿੱਤਾ', 'ditta'],
  ['ਇਸ਼ਕ', 'ishq'],
  ['ਯਾਰ', 'yaar'],
  ['ਪਿਆਰ', 'pyaar']
])

// Devanagari independent vowels
const DEVA_INDEPENDENT_VOWELS = {
  '\u0905': 'a',
  '\u0906': 'aa',
  '\u0907': 'i',
  '\u0908': 'ee',
  '\u0909': 'u',
  '\u090A': 'oo',
  '\u090B': 'ri',
  '\u090E': 'e',
  '\u090F': 'e',
  '\u0910': 'ai',
  '\u0911': 'o',
  '\u0912': 'o',
  '\u0913': 'o',
  '\u0914': 'au'
}

// Devanagari matras (dependent vowel signs)
const DEVA_MATRAS = {
  '\u093E': 'aa',
  '\u093F': 'i',
  '\u0940': 'ee',
  '\u0941': 'u',
  '\u0942': 'oo',
  '\u0943': 'ri',
  '\u0945': 'e',
  '\u0947': 'e',
  '\u0948': 'ai',
  '\u0949': 'o',
  '\u094B': 'o',
  '\u094C': 'au'
}

// Devanagari base consonants (without nukta)
const DEVA_CONSONANTS = {
  '\u0915': 'k',
  '\u0916': 'kh',
  '\u0917': 'g',
  '\u0918': 'gh',
  '\u0919': 'ng',
  '\u091A': 'ch',
  '\u091B': 'chh',
  '\u091C': 'j',
  '\u091D': 'jh',
  '\u091E': 'ny',
  '\u091F': 't',
  '\u0920': 'th',
  '\u0921': 'd',
  '\u0922': 'dh',
  '\u0923': 'n',
  '\u0924': 't',
  '\u0925': 'th',
  '\u0926': 'd',
  '\u0927': 'dh',
  '\u0928': 'n',
  '\u092A': 'p',
  '\u092B': 'ph',
  '\u092C': 'b',
  '\u092D': 'bh',
  '\u092E': 'm',
  '\u092F': 'y',
  '\u0930': 'r',
  '\u0931': 'r',
  '\u0932': 'l',
  '\u0933': 'l',
  '\u0935': 'v',
  '\u0936': 'sh',
  '\u0937': 'sh',
  '\u0938': 's',
  '\u0939': 'h'
}

// Devanagari pre-composed nukta consonants
const DEVA_NUKTA_CONSONANTS = {
  '\u0958': 'q',
  '\u0959': 'kh',
  '\u095A': 'gh',
  '\u095B': 'z',
  '\u095C': 'd',
  '\u095D': 'dh',
  '\u095E': 'f',
  '\u095F': 'y'
}

// Gurmukhi independent vowels
const GUR_INDEPENDENT_VOWELS = {
  '\u0A05': 'a',
  '\u0A06': 'aa',
  '\u0A07': 'i',
  '\u0A08': 'ee',
  '\u0A09': 'u',
  '\u0A0A': 'oo',
  '\u0A0F': 'e',
  '\u0A10': 'ai',
  '\u0A13': 'o',
  '\u0A14': 'au'
}

// Gurmukhi matras
const GUR_MATRAS = {
  '\u0A3E': 'aa',
  '\u0A3F': 'i',
  '\u0A40': 'ee',
  '\u0A41': 'u',
  '\u0A42': 'oo',
  '\u0A47': 'e',
  '\u0A48': 'ai',
  '\u0A4B': 'o',
  '\u0A4C': 'au'
}

// Gurmukhi consonants
const GUR_CONSONANTS = {
  '\u0A38': 's',
  '\u0A39': 'h',
  '\u0A15': 'k',
  '\u0A16': 'kh',
  '\u0A17': 'g',
  '\u0A18': 'gh',
  '\u0A19': 'ng',
  '\u0A1A': 'ch',
  '\u0A1B': 'chh',
  '\u0A1C': 'j',
  '\u0A1D': 'jh',
  '\u0A1E': 'ny',
  '\u0A1F': 't',
  '\u0A20': 'th',
  '\u0A21': 'd',
  '\u0A22': 'dh',
  '\u0A23': 'n',
  '\u0A24': 't',
  '\u0A25': 'th',
  '\u0A26': 'd',
  '\u0A27': 'dh',
  '\u0A28': 'n',
  '\u0A2A': 'p',
  '\u0A2B': 'ph',
  '\u0A2C': 'b',
  '\u0A2D': 'bh',
  '\u0A2E': 'm',
  '\u0A2F': 'y',
  '\u0A30': 'r',
  '\u0A32': 'l',
  '\u0A35': 'v',
  '\u0A5C': 'r',
  '\u0A59': 'kh',
  '\u0A5A': 'gh',
  '\u0A5B': 'z',
  '\u0A5E': 'f'
}

/**
 * Transliterates a single Devanagari word applying phonological schwa deletion and nasalization
 */
function transliterateDevanagariWord(word) {
  if (!word) return ''
  const trimmed = word.trim()
  if (COMMON_HINDI_WORDS.has(trimmed)) {
    return COMMON_HINDI_WORDS.get(trimmed)
  }

  // Akshara segmentation
  // Each segment: { base, matra, hasVirama, hasAnusvara, hasChandrabindu, hasNukta }
  const segments = []
  const chars = Array.from(trimmed)
  const len = chars.length

  for (let i = 0; i < len; i++) {
    const ch = chars[i]

    // 1. Independent Vowel
    if (DEVA_INDEPENDENT_VOWELS[ch]) {
      segments.push({
        type: 'independent_vowel',
        roman: DEVA_INDEPENDENT_VOWELS[ch],
        hasAnusvara: false,
        hasChandrabindu: false
      })
      continue
    }

    // 2. Consonant
    let baseRoman = null
    let hasNukta = false

    if (DEVA_NUKTA_CONSONANTS[ch]) {
      baseRoman = DEVA_NUKTA_CONSONANTS[ch]
      hasNukta = true
    } else if (DEVA_CONSONANTS[ch]) {
      baseRoman = DEVA_CONSONANTS[ch]
      // Check for explicit following nukta \u093C
      if (i + 1 < len && chars[i + 1] === '\u093C') {
        hasNukta = true
        i++ // consume nukta
        if (ch === '\u0915') baseRoman = 'q'
        else if (ch === '\u0916') baseRoman = 'kh'
        else if (ch === '\u0917') baseRoman = 'gh'
        else if (ch === '\u091C') baseRoman = 'z'
        else if (ch === '\u0921') baseRoman = 'd'
        else if (ch === '\u0922') baseRoman = 'dh'
        else if (ch === '\u092B') baseRoman = 'f'
      }
    }

    if (baseRoman) {
      let matraRoman = null
      let hasVirama = false
      let hasAnusvara = false
      let hasChandrabindu = false

      // Check subsequent modifiers
      while (i + 1 < len) {
        const next = chars[i + 1]
        if (next === '\u094D') {
          // Virama / Halant
          hasVirama = true
          i++
        } else if (DEVA_MATRAS[next]) {
          matraRoman = DEVA_MATRAS[next]
          i++
        } else if (next === '\u0902') {
          // Anusvara
          hasAnusvara = true
          i++
        } else if (next === '\u0901') {
          // Chandrabindu
          hasChandrabindu = true
          i++
        } else if (next === '\u0903') {
          // Visarga
          matraRoman = (matraRoman || '') + 'h'
          i++
        } else {
          break
        }
      }

      segments.push({
        type: 'consonant',
        consonant: baseRoman,
        matra: matraRoman,
        hasVirama,
        hasAnusvara,
        hasChandrabindu,
        hasNukta
      })
      continue
    }

    // 3. Modifier on previous segment if stray
    if (ch === '\u0902') {
      if (segments.length > 0) segments[segments.length - 1].hasAnusvara = true
      continue
    }
    if (ch === '\u0901') {
      if (segments.length > 0) segments[segments.length - 1].hasChandrabindu = true
      continue
    }
  }

  const numSegs = segments.length
  if (numSegs === 0) return ''

  // Single consonant word (e.g. 'न' -> 'na', 'त' -> 'ta')
  if (numSegs === 1 && segments[0].type === 'consonant' && !segments[0].matra && !segments[0].hasVirama) {
    let r = segments[0].consonant + 'a'
    if (segments[0].hasAnusvara || segments[0].hasChandrabindu) r += 'n'
    return r
  }

  // Schwa deletion rule pass
  const resultParts = []

  for (let idx = 0; idx < numSegs; idx++) {
    const seg = segments[idx]

    if (seg.type === 'independent_vowel') {
      let v = seg.roman
      if (seg.hasAnusvara || seg.hasChandrabindu) {
        v += v.endsWith('i') || v.endsWith('e') || v.endsWith('u') || v.endsWith('o') ? 'n' : 'n'
      }
      resultParts.push(v)
      continue
    }

    // Consonant
    let part = seg.consonant

    if (seg.hasVirama) {
      // Halant: zero vowel
    } else if (seg.matra) {
      // Explicit matra vowel
      let m = seg.matra
      // Word-final 'ee' (\u0940) naturally renders as 'i' (e.g. jaati, meri, kami)
      if (m === 'ee' && idx === numSegs - 1) {
        m = 'i'
      }
      part += m
    } else {
      // Inherent schwa /a/ evaluation
      const isWordFinal = idx === numSegs - 1

      if (isWordFinal) {
        // Schwa deletion at end of word: do NOT append 'a'
        // e.g. log, par, yaad, dil, sach, mod
      } else {
        // Medial schwa deletion evaluation
        // In VCaCV contexts (e.g. samajhna, karte, sapne, lagta, dhadkan)
        let deleteMedialSchwa = false

        // Check 3-syllable VCaCV: prev has vowel, next has explicit matra or is final
        if (idx === 1 && numSegs === 3) {
          const nextSeg = segments[2]
          if (nextSeg.matra || nextSeg.type === 'independent_vowel') {
            deleteMedialSchwa = true
          }
        } else if (idx === 1 && numSegs === 4) {
          // 4-syllable word pattern C1 a C2 a C3 a C4 -> C1 a C2 C3 a C4 (e.g. dhadkan, bachpan, akbar)
          deleteMedialSchwa = true
        } else if (idx === 2 && numSegs === 4 && segments[3].matra) {
          // e.g. chamakta, samajhta
          deleteMedialSchwa = true
        }

        if (!deleteMedialSchwa) {
          part += 'a'
        }
      }
    }

    // Nasalization (Anusvara / Chandrabindu)
    if (seg.hasAnusvara || seg.hasChandrabindu) {
      // Lookahead: if followed by labial consonant (p, ph, b, bh, m), use 'm'
      const nextSeg = idx + 1 < numSegs ? segments[idx + 1] : null
      const isNextLabial =
        nextSeg &&
        nextSeg.type === 'consonant' &&
        (nextSeg.consonant.startsWith('p') ||
          nextSeg.consonant.startsWith('b') ||
          nextSeg.consonant.startsWith('m'))

      if (isNextLabial) {
        part += 'm'
      } else {
        // Common lyrical nasal endings
        if (part.endsWith('e') || part.endsWith('ai')) {
          part += 'in'
        } else if (part.endsWith('o') || part.endsWith('u') || part.endsWith('oo')) {
          part += 'n'
        } else {
          part += 'n'
        }
      }
    }

    resultParts.push(part)
  }

  let finalWord = resultParts.join('')

  // Clean double-n or oddities
  finalWord = finalWord.replace(/nn/g, 'n').replace(/aain/g, 'aayan')

  return finalWord
}

/**
 * Transliterates a single Gurmukhi word applying schwa deletion and addak gemination
 */
function transliterateGurmukhiWord(word) {
  if (!word) return ''
  const trimmed = word.trim()
  if (COMMON_PUNJABI_WORDS.has(trimmed)) {
    return COMMON_PUNJABI_WORDS.get(trimmed)
  }

  const segments = []
  const chars = Array.from(trimmed)
  const len = chars.length
  let nextIsGeminated = false

  for (let i = 0; i < len; i++) {
    const ch = chars[i]

    // Addak geminator (doubles next consonant, e.g. ਗੱਲ -> gall)
    if (ch === '\u0A71') {
      nextIsGeminated = true
      continue
    }

    if (GUR_INDEPENDENT_VOWELS[ch]) {
      segments.push({
        type: 'independent_vowel',
        roman: GUR_INDEPENDENT_VOWELS[ch],
        hasTippiOrBindi: false
      })
      continue
    }

    const baseRoman = GUR_CONSONANTS[ch]
    if (baseRoman) {
      let geminatedConsonant = baseRoman
      if (nextIsGeminated) {
        // Double the leading consonant letter (e.g. 'l' -> 'll', 't' -> 'tt', 'ch' -> 'cch')
        geminatedConsonant = baseRoman.length > 1 ? baseRoman[0] + baseRoman : baseRoman + baseRoman
        nextIsGeminated = false
      }

      let matraRoman = null
      let hasVirama = false
      let hasTippiOrBindi = false

      while (i + 1 < len) {
        const next = chars[i + 1]
        if (next === '\u0A4D') {
          hasVirama = true
          i++
        } else if (GUR_MATRAS[next]) {
          matraRoman = GUR_MATRAS[next]
          i++
        } else if (next === '\u0A70' || next === '\u0A02') {
          hasTippiOrBindi = true
          i++
        } else {
          break
        }
      }

      segments.push({
        type: 'consonant',
        consonant: geminatedConsonant,
        matra: matraRoman,
        hasVirama,
        hasTippiOrBindi
      })
      continue
    }

    if (ch === '\u0A70' || ch === '\u0A02') {
      if (segments.length > 0) segments[segments.length - 1].hasTippiOrBindi = true
      continue
    }
  }

  const numSegs = segments.length
  if (numSegs === 0) return ''

  if (numSegs === 1 && segments[0].type === 'consonant' && !segments[0].matra && !segments[0].hasVirama) {
    return segments[0].consonant + 'a'
  }

  const resultParts = []
  for (let idx = 0; idx < numSegs; idx++) {
    const seg = segments[idx]
    if (seg.type === 'independent_vowel') {
      let v = seg.roman
      if (seg.hasTippiOrBindi) v += 'n'
      resultParts.push(v)
      continue
    }

    let part = seg.consonant
    if (seg.hasVirama) {
      // zero vowel
    } else if (seg.matra) {
      let m = seg.matra
      if (m === 'ee' && idx === numSegs - 1) m = 'i'
      part += m
    } else {
      const isWordFinal = idx === numSegs - 1
      if (!isWordFinal) {
        let deleteSchwa = false
        if (idx === 1 && numSegs === 3 && segments[2].matra) {
          deleteSchwa = true
        } else if (idx === 1 && numSegs === 4) {
          deleteSchwa = true
        }
        if (!deleteSchwa) {
          part += 'a'
        }
      }
    }

    if (seg.hasTippiOrBindi) {
      part += 'n'
    }

    resultParts.push(part)
  }

  return resultParts.join('')
}

/**
 * Checks if a string contains any Devanagari or Gurmukhi characters
 */
export function hasIndicScript(text) {
  if (!text || typeof text !== 'string') return false
  return /[\u0900-\u097F\u0A00-\u0A7F]/.test(text)
}

/**
 * Main Transliteration function:
 * Converts Devanagari & Gurmukhi words into natural, readable Romanized Hinglish/Punjabi.
 * Preserves all Latin words, numbers, brackets, punctuation, and whitespace exactly as-is.
 * Strips Indic danda ('।') and converts Indic digits to Arabic numerals ('0-9').
 *
 * @param {string} text - Raw lyric line or title string
 * @returns {string} Transliterated clean Hinglish string
 */
export function transliterateToRoman(text) {
  if (!text || typeof text !== 'string') return ''
  if (!hasIndicScript(text)) return text

  // 1. Convert Indic numerals to Western digits
  let processed = text
    .replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[\u0A66-\u0A6F]/g, (d) => String(d.charCodeAt(0) - 0x0A66))
    // Replace Danda with comma or remove
    .replace(/\s*[\u0964\u0965]+\s*$/g, '')
    .replace(/\s*[\u0964\u0965]\s*/g, ', ')

  // 2. Tokenize by words vs delimiters
  // Matches consecutive Devanagari/Gurmukhi characters as distinct words
  const tokenRegex = /([\u0900-\u097F]+|[\u0A00-\u0A7F]+|[^\u0900-\u097F\u0A00-\u0A7F]+)/g
  const tokens = processed.match(tokenRegex)
  if (!tokens) return text

  const convertedTokens = tokens.map((tok) => {
    if (/^[\u0900-\u097F]+$/.test(tok)) {
      return transliterateDevanagariWord(tok)
    }
    if (/^[\u0A00-\u0A7F]+$/.test(tok)) {
      return transliterateGurmukhiWord(tok)
    }
    return tok
  })

  let output = convertedTokens.join('')

  // Clean up punctuation spacing
  output = output
    .replace(/\s+,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim()

  // Clean first letter capitalization for natural lyric display
  if (output.length > 0) {
    const firstChar = output[0]
    if (/[a-z]/.test(firstChar)) {
      output = firstChar.toUpperCase() + output.slice(1)
    }
  }

  return output
}
