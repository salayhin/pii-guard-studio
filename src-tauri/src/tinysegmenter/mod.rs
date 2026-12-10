//! TinySegmenter (Taku Kudo's statistical Japanese word splitter), vendored from the `tinysegmenter` crate 0.1.1
//! (MIT, see weights.rs). The crate made invalid chars as boundary markers, which panics on current Rust.
//! Changing this or the weights is a Model change: re-run the eval (ADR 0005).

mod weights;
use std::collections::HashMap;
use std::hash::Hash;
use weights::*;

fn score<T: Eq + Hash>(d: &HashMap<T, i32>, s: &T) -> i32 {
    d.get(s).copied().unwrap_or(0)
}

fn ctype(c: char) -> char {
    match c as u32 {
        0x4E00 | 0x4E8C | 0x4E09 | 0x56DB | 0x4E94 | 0x516D | 0x4E03 | 0x516B | 0x4E5D | 0x5341 => 'M',
        0x767E | 0x5343 | 0x4E07 | 0x5104 | 0x5146 => 'M',
        0x4E00..=0x9FA0 | 0x3005 | 0x3006 | 0x30F5 | 0x30F6 => 'H',
        0x3041..=0x3093 => 'I',
        0x30A1..=0x30F4 | 0x30FC | 0xFF71..=0xFF9D | 0xFF9E | 0xFF70 => 'K',
        0x61..=0x7A | 0x41..=0x5A | 0xFF41..=0xFF5A | 0xFF21..=0xFF3A => 'A',
        0x30..=0x39 | 0xFF10..=0xFF19 => 'N',
        _ => 'O',
    }
}

pub fn tokenize(s: &str) -> Vec<String> {
    if s.is_empty() {
        return Vec::new();
    }
    let seg: Vec<char> = [B3, B2, B1].into_iter().chain(s.chars()).chain([E1, E2, E3]).collect();
    let ct: Vec<char> = ['O'; 3].into_iter().chain(s.chars().map(ctype)).chain(['O'; 3]).collect();
    let mut result = Vec::new();
    let mut word = seg[3].to_string();
    let mut p = ['U'; 3];
    for i in 4..seg.len() - 3 {
        let w = &seg[i - 3..i + 3];
        let c = &ct[i - 3..i + 3];
        let total = BIAS
            + score(&UP1, &p[0]) + score(&UP2, &p[1]) + score(&UP3, &p[2])
            + score(&BP1, &(p[0], p[1])) + score(&BP2, &(p[1], p[2]))
            + score(&UW1, &w[0]) + score(&UW2, &w[1]) + score(&UW3, &w[2])
            + score(&UW4, &w[3]) + score(&UW5, &w[4]) + score(&UW6, &w[5])
            + score(&BW1, &(w[1], w[2])) + score(&BW2, &(w[2], w[3])) + score(&BW3, &(w[3], w[4]))
            + score(&TW1, &(w[0], w[1], w[2])) + score(&TW2, &(w[1], w[2], w[3]))
            + score(&TW3, &(w[2], w[3], w[4])) + score(&TW4, &(w[3], w[4], w[5]))
            + score(&UC1, &c[0]) + score(&UC2, &c[1]) + score(&UC3, &c[2])
            + score(&UC4, &c[3]) + score(&UC5, &c[4]) + score(&UC6, &c[5])
            + score(&BC1, &(c[1], c[2])) + score(&BC2, &(c[2], c[3])) + score(&BC3, &(c[3], c[4]))
            + score(&TC1, &(c[0], c[1], c[2])) + score(&TC2, &(c[1], c[2], c[3]))
            + score(&TC3, &(c[2], c[3], c[4])) + score(&TC4, &(c[3], c[4], c[5]))
            + score(&UQ1, &(p[0], c[0])) + score(&UQ2, &(p[1], c[1])) + score(&UQ3, &(p[2], c[2]))
            + score(&BQ1, &(p[1], c[1], c[2])) + score(&BQ2, &(p[1], c[2], c[3]))
            + score(&BQ3, &(p[2], c[1], c[2])) + score(&BQ4, &(p[2], c[2], c[3]))
            + score(&TQ1, &(p[1], c[0], c[1], c[2])) + score(&TQ2, &(p[1], c[1], c[2], c[3]))
            + score(&TQ3, &(p[2], c[0], c[1], c[2])) + score(&TQ4, &(p[2], c[1], c[2], c[3]));
        // As in the JavaScript original and the Python port the eval used: a boundary only above 0.
        let boundary = total > 0;
        p = [p[1], p[2], if boundary { 'B' } else { 'O' }];
        if boundary {
            result.push(std::mem::take(&mut word));
        }
        word.push(seg[i]);
    }
    result.push(word);
    result
}
