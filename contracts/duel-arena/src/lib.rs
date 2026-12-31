#![no_std]

//! The Coliseum's escrow: it holds the stake of both duelists and pays it.
//!
//! What it guarantees:
//!  - Nobody is matched against terms they did not sign: the challenger names
//!    the rival, the stake, the rules version and the hash of their own sheet,
//!    and the rival signs over that same duel.
//!  - A pot never gets stuck. Every phase has a deadline, and past it anyone
//!    can send each stake back to its owner (`refund`).
//!  - A duel only ever pays out what was deposited for it.
//!
//! What it does not do: watch the fight. The blows are resolved by both games
//! (lib/duel.js) and the contract pays when the loser signs the defeat
//! (`concede`), or when a claim goes undisputed. A loser who refuses to sign can
//! turn the duel into a draw; they cannot win the pot or freeze it.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    Address, BytesN, Env, String,
};

#[contract]
pub struct DuelArena;

/// One duel, keyed by a caller-chosen nonce so the same duel can never be
/// funded or settled twice.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Duel {
    pub challenger: Address,
    pub opponent: Address,
    pub stake: i128,
    /// sha256 of what each side fights with, fixed before the fight.
    pub script_hash_c: BytesN<32>,
    pub script_hash_o: Option<BytesN<32>>,
    /// Ledger of the acceptance: a number neither side writes by hand. The
    /// opponent does choose when to accept, so it is not a source of luck to
    /// bet on by itself.
    pub seed: Option<u32>,
    pub engine_version: String,
    pub content_hash: BytesN<32>,
    /// Until when the duel can be accepted.
    pub accept_deadline: u64,
    /// Until when an accepted duel can be revealed and claimed.
    pub reveal_deadline: Option<u64>,
    /// Until when a claim can be disputed. Set by the first claim.
    pub settle_deadline: Option<u64>,
    pub revealed_c: Option<String>,
    pub revealed_o: Option<String>,
    pub claim: Option<Address>,
    pub contested: bool,
    pub settled: bool,
    /// Who was paid the pot. Stays empty when the stakes went back.
    pub winner: Option<Address>,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Token,
    Duel(u64),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Error {
    NoSuchDuel = 1,
    NonceTaken = 2,
    WrongPhase = 3,
    NotParticipant = 4,
    HashMismatch = 5,
    DeadlineNotReached = 6,
    AlreadySettled = 7,
    ContestedNeedsConsensus = 8,
    BadWinner = 9,
    BadStake = 10,
    SameAccount = 11,
    DeadlinePassed = 12,
}

#[contractevent]
pub struct Created {
    #[topic]
    pub nonce: u64,
    pub challenger: Address,
    pub opponent: Address,
    pub stake: i128,
}

#[contractevent]
pub struct Accepted {
    #[topic]
    pub nonce: u64,
    pub seed: u32,
}

#[contractevent]
pub struct Paid {
    #[topic]
    pub nonce: u64,
    pub winner: Address,
    pub pot: i128,
}

#[contractevent]
pub struct Refunded {
    #[topic]
    pub nonce: u64,
}

/// How long a challenge waits for the rival's deposit (seconds).
const ACCEPT_WINDOW: u64 = 60 * 60;
/// How long both sides have to finish once the two deposits are in.
const REVEAL_WINDOW: u64 = 60 * 60;
/// Dispute window after a result is published before anyone may settle it.
const DISPUTE_WINDOW: u64 = 10 * 60;

/// Ledgers in a day, at one every five seconds.
const DAY: u32 = 17_280;
/// A duel lives hours; keep its record readable for a month.
const KEEP: u32 = 30 * DAY;

fn save(env: &Env, nonce: u64, duel: &Duel) {
    let key = DataKey::Duel(nonce);
    let store = env.storage().persistent();
    store.set(&key, duel);
    store.extend_ttl(&key, KEEP - DAY, KEEP);
    env.storage().instance().extend_ttl(KEEP - DAY, KEEP);
}

fn load(env: &Env, nonce: u64) -> Duel {
    env.storage()
        .persistent()
        .get(&DataKey::Duel(nonce))
        .unwrap_or_else(|| panic_with_error!(env, Error::NoSuchDuel))
}

/// A duel that still holds money.
fn open(env: &Env, nonce: u64) -> Duel {
    let duel = load(env, nonce);
    if duel.settled {
        panic_with_error!(env, Error::AlreadySettled);
    }
    duel
}

/// A duel with both deposits in. Everything that pays a pot of two stakes goes
/// through here: with one deposit, the second stake would come out of somebody
/// else's duel.
fn funded(env: &Env, nonce: u64) -> Duel {
    let duel = open(env, nonce);
    if duel.script_hash_o.is_none() {
        panic_with_error!(env, Error::WrongPhase);
    }
    duel
}

fn client(env: &Env) -> token::Client<'_> {
    let id: Address = env.storage().instance().get(&DataKey::Token).unwrap();
    token::Client::new(env, &id)
}

/// Close the duel first and move the money after.
fn pay_pot(env: &Env, nonce: u64, mut duel: Duel, winner: Address) {
    let pot = duel.stake * 2;
    duel.settled = true;
    duel.winner = Some(winner.clone());
    save(env, nonce, &duel);
    client(env).transfer(&env.current_contract_address(), &winner, &pot);
    Paid { nonce, winner, pot }.publish(env);
}

fn send_back(env: &Env, nonce: u64, mut duel: Duel) {
    duel.settled = true;
    save(env, nonce, &duel);
    let here = env.current_contract_address();
    let money = client(env);
    money.transfer(&here, &duel.challenger, &duel.stake);
    if duel.script_hash_o.is_some() {
        money.transfer(&here, &duel.opponent, &duel.stake);
    }
    Refunded { nonce }.publish(env);
}

#[contractimpl]
impl DuelArena {
    pub fn __constructor(env: &Env, token: Address) {
        env.storage().instance().set(&DataKey::Token, &token);
    }

    /// The asset every stake is paid in.
    pub fn token(env: &Env) -> Address {
        env.storage().instance().get(&DataKey::Token).unwrap()
    }

    /// Challenge: deposit the stake and commit the hash of what the challenger
    /// fights with, before the rival signs anything.
    #[allow(clippy::too_many_arguments)]
    pub fn create_duel(
        env: &Env,
        nonce: u64,
        challenger: Address,
        opponent: Address,
        stake: i128,
        script_hash: BytesN<32>,
        engine_version: String,
        content_hash: BytesN<32>,
    ) {
        challenger.require_auth();
        if stake <= 0 {
            panic_with_error!(env, Error::BadStake);
        }
        if challenger == opponent {
            panic_with_error!(env, Error::SameAccount);
        }
        if env.storage().persistent().has(&DataKey::Duel(nonce)) {
            panic_with_error!(env, Error::NonceTaken);
        }
        let duel = Duel {
            challenger: challenger.clone(),
            opponent: opponent.clone(),
            stake,
            script_hash_c: script_hash,
            script_hash_o: None,
            seed: None,
            engine_version,
            content_hash,
            accept_deadline: env.ledger().timestamp() + ACCEPT_WINDOW,
            reveal_deadline: None,
            settle_deadline: None,
            revealed_c: None,
            revealed_o: None,
            claim: None,
            contested: false,
            settled: false,
            winner: None,
        };
        save(env, nonce, &duel);
        client(env).transfer(&challenger, &env.current_contract_address(), &stake);
        Created {
            nonce,
            challenger,
            opponent,
            stake,
        }
        .publish(env);
    }

    /// The rival matches the stake and commits their own hash.
    pub fn accept_duel(env: &Env, nonce: u64, script_hash: BytesN<32>, from: Address) {
        from.require_auth();
        let mut duel = open(env, nonce);
        if duel.script_hash_o.is_some() {
            panic_with_error!(env, Error::WrongPhase);
        }
        if from != duel.opponent {
            panic_with_error!(env, Error::NotParticipant);
        }
        let now = env.ledger().timestamp();
        if now > duel.accept_deadline {
            panic_with_error!(env, Error::DeadlinePassed);
        }
        let seed = env.ledger().sequence();
        duel.script_hash_o = Some(script_hash);
        duel.seed = Some(seed);
        duel.reveal_deadline = Some(now + REVEAL_WINDOW);
        save(env, nonce, &duel);
        client(env).transfer(&from, &env.current_contract_address(), &duel.stake);
        Accepted { nonce, seed }.publish(env);
    }

    /// The challenger takes the stake back while nobody has accepted.
    pub fn cancel_duel(env: &Env, nonce: u64) {
        let duel = open(env, nonce);
        duel.challenger.require_auth();
        if duel.script_hash_o.is_some() {
            panic_with_error!(env, Error::WrongPhase);
        }
        send_back(env, nonce, duel);
    }

    /// The loser signs the defeat and the rival is paid at once. It is the one
    /// verdict nobody can fake: it only ever costs money to whoever signs it.
    pub fn concede(env: &Env, nonce: u64, loser: Address) {
        loser.require_auth();
        let duel = funded(env, nonce);
        let winner = if loser == duel.challenger {
            duel.opponent.clone()
        } else if loser == duel.opponent {
            duel.challenger.clone()
        } else {
            panic_with_error!(env, Error::NotParticipant)
        };
        pay_pot(env, nonce, duel, winner);
    }

    fn reveal(env: &Env, nonce: u64, challenger: bool, script: String) {
        let mut duel = funded(env, nonce);
        if duel.claim.is_some() {
            panic_with_error!(env, Error::WrongPhase);
        }
        if env.ledger().timestamp() > duel.reveal_deadline.unwrap() {
            panic_with_error!(env, Error::DeadlinePassed);
        }
        let expected = if challenger {
            duel.script_hash_c.clone()
        } else {
            duel.script_hash_o.clone().unwrap()
        };
        if env.crypto().sha256(&script.to_bytes()).to_bytes() != expected {
            panic_with_error!(env, Error::HashMismatch);
        }
        if challenger {
            duel.revealed_c = Some(script);
        } else {
            duel.revealed_o = Some(script);
        }
        save(env, nonce, &duel);
    }

    /// Publish what the challenger committed to. No signature needed: only the
    /// text behind the hash is accepted, whoever sends it.
    pub fn reveal_challenger(env: &Env, nonce: u64, script: String) {
        Self::reveal(env, nonce, true, script);
    }

    pub fn reveal_opponent(env: &Env, nonce: u64, script: String) {
        Self::reveal(env, nonce, false, script);
    }

    /// With both sides revealed, a player claims their own victory. The first
    /// claim opens the dispute window; the rival disputes by claiming too.
    pub fn publish_result(env: &Env, nonce: u64, winner: Address) {
        winner.require_auth();
        let mut duel = funded(env, nonce);
        if winner != duel.challenger && winner != duel.opponent {
            panic_with_error!(env, Error::BadWinner);
        }
        if duel.revealed_c.is_none() || duel.revealed_o.is_none() {
            panic_with_error!(env, Error::WrongPhase);
        }
        let now = env.ledger().timestamp();
        match duel.claim.clone() {
            None => {
                if now > duel.reveal_deadline.unwrap() {
                    panic_with_error!(env, Error::DeadlinePassed);
                }
                duel.claim = Some(winner);
                duel.settle_deadline = Some(now + DISPUTE_WINDOW);
            }
            Some(first) => {
                if now > duel.settle_deadline.unwrap() {
                    panic_with_error!(env, Error::DeadlinePassed);
                }
                if first != winner {
                    duel.contested = true;
                }
            }
        }
        save(env, nonce, &duel);
    }

    /// Both participants agree on a winner: pays at once, even if contested.
    pub fn resolve_consensus(env: &Env, nonce: u64, winner: Address) {
        let duel = funded(env, nonce);
        duel.challenger.require_auth();
        duel.opponent.require_auth();
        if winner != duel.challenger && winner != duel.opponent {
            panic_with_error!(env, Error::BadWinner);
        }
        pay_pot(env, nonce, duel, winner);
    }

    /// Pay an undisputed claim once its window has passed. Anyone may send it.
    pub fn settle(env: &Env, nonce: u64) {
        let duel = funded(env, nonce);
        let (winner, deadline) = match (duel.claim.clone(), duel.settle_deadline) {
            (Some(winner), Some(deadline)) => (winner, deadline),
            _ => panic_with_error!(env, Error::WrongPhase),
        };
        if env.ledger().timestamp() <= deadline {
            panic_with_error!(env, Error::DeadlineNotReached);
        }
        if duel.contested {
            panic_with_error!(env, Error::ContestedNeedsConsensus);
        }
        pay_pot(env, nonce, duel, winner);
    }

    /// The way out of every dead end: past the deadline of the phase the duel
    /// is stuck in, each stake goes back to its owner. Anyone may send it.
    ///  - nobody accepted: after `accept_deadline`;
    ///  - accepted and nobody claimed: after `reveal_deadline`;
    ///  - claimed by both: after `settle_deadline`.
    /// A single undisputed claim is not a dead end: that one is `settle`.
    pub fn refund(env: &Env, nonce: u64) {
        let duel = open(env, nonce);
        let deadline = if duel.script_hash_o.is_none() {
            duel.accept_deadline
        } else if duel.claim.is_none() {
            duel.reveal_deadline.unwrap()
        } else if duel.contested {
            duel.settle_deadline.unwrap()
        } else {
            panic_with_error!(env, Error::WrongPhase)
        };
        if env.ledger().timestamp() <= deadline {
            panic_with_error!(env, Error::DeadlineNotReached);
        }
        send_back(env, nonce, duel);
    }

    /// Read helper for front ends and verifiers.
    pub fn duel(env: &Env, nonce: u64) -> Duel {
        load(env, nonce)
    }
}

#[cfg(test)]
mod test;
