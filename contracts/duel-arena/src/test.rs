extern crate std;

use crate::{DuelArena, DuelArenaClient, Error};
use soroban_sdk::{
    testutils::{Address as _, Ledger as _, MockAuth, MockAuthInvoke},
    token::{Client as TokenClient, StellarAssetClient},
    Address, BytesN, Env, IntoVal, String,
};

const HOUR: u64 = 60 * 60;
const DISPUTE: u64 = 10 * 60;
const START: i128 = 10_000;

struct Arena {
    env: Env,
    alice: Address,
    bob: Address,
    arena: DuelArenaClient<'static>,
    token: TokenClient<'static>,
}

impl Arena {
    fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let alice = Address::generate(&env);
        let bob = Address::generate(&env);
        let asset = env.register_stellar_asset_contract_v2(admin);
        let mint = StellarAssetClient::new(&env, &asset.address());
        mint.mint(&alice, &START);
        mint.mint(&bob, &START);
        let id = env.register(DuelArena, (asset.address(),));
        Arena {
            arena: DuelArenaClient::new(&env, &id),
            token: TokenClient::new(&env, &asset.address()),
            env,
            alice,
            bob,
        }
    }

    fn text(&self, s: &str) -> String {
        String::from_str(&self.env, s)
    }

    fn sha(&self, s: &str) -> BytesN<32> {
        self.env
            .crypto()
            .sha256(&self.text(s).to_bytes())
            .to_bytes()
    }

    fn create(&self, nonce: u64, stake: i128) {
        self.arena.create_duel(
            &nonce,
            &self.alice,
            &self.bob,
            &stake,
            &self.sha("sheet A"),
            &self.text("runa/1"),
            &self.sha("rules"),
        );
    }

    fn accept(&self, nonce: u64) {
        self.arena
            .accept_duel(&nonce, &self.sha("sheet B"), &self.bob);
    }

    fn reveal_both(&self, nonce: u64) {
        self.arena.reveal_challenger(&nonce, &self.text("sheet A"));
        self.arena.reveal_opponent(&nonce, &self.text("sheet B"));
    }

    fn wait(&self, seconds: u64) {
        self.env.ledger().with_mut(|l| l.timestamp += seconds);
    }

    /// Alice, Bob and what the contract still holds.
    fn money(&self) -> (i128, i128, i128) {
        (
            self.token.balance(&self.alice),
            self.token.balance(&self.bob),
            self.token.balance(&self.arena.address),
        )
    }
}

macro_rules! fails {
    ($call:expr, $error:expr) => {
        assert_eq!($call.err().unwrap().unwrap(), $error.into())
    };
}

#[test]
fn the_loser_signs_and_the_winner_is_paid_at_once() {
    let t = Arena::new();
    t.create(1, 500);
    assert_eq!(t.money(), (9_500, 10_000, 500));
    t.accept(1);
    assert_eq!(t.money(), (9_500, 9_500, 1_000));

    t.arena.concede(&1, &t.bob);

    assert_eq!(t.money(), (10_500, 9_500, 0));
    let duel = t.arena.duel(&1);
    assert!(duel.settled);
    assert_eq!(duel.winner, Some(t.alice.clone()));
    fails!(t.arena.try_concede(&1, &t.alice), Error::AlreadySettled);
}

#[test]
fn the_challenger_can_be_the_one_who_loses() {
    let t = Arena::new();
    t.create(1, 500);
    t.accept(1);
    t.arena.concede(&1, &t.alice);
    assert_eq!(t.money(), (9_500, 10_500, 0));
}

#[test]
fn only_the_loser_can_sign_the_defeat() {
    let t = Arena::new();
    t.create(1, 500);
    t.accept(1);

    let stranger = Address::generate(&t.env);
    fails!(t.arena.try_concede(&1, &stranger), Error::NotParticipant);

    // Alice signs a call that says Bob gave up: without Bob it does not pass.
    let forged = t
        .arena
        .mock_auths(&[MockAuth {
            address: &t.alice,
            invoke: &MockAuthInvoke {
                contract: &t.arena.address,
                fn_name: "concede",
                args: (1u64, t.bob.clone()).into_val(&t.env),
                sub_invokes: &[],
            },
        }])
        .try_concede(&1, &t.bob);
    assert!(forged.is_err());
    assert_eq!(t.money(), (9_500, 9_500, 1_000));
}

#[test]
fn an_unmatched_stake_never_pays_a_double_pot() {
    // Two duels of the same accounts. Only the first one has both deposits, and
    // the second must not be able to spend them.
    let t = Arena::new();
    t.create(1, 500);
    t.accept(1);
    t.create(2, 500);

    fails!(
        t.arena.try_resolve_consensus(&2, &t.alice),
        Error::WrongPhase
    );
    fails!(t.arena.try_concede(&2, &t.bob), Error::WrongPhase);
    fails!(
        t.arena.try_publish_result(&2, &t.alice),
        Error::WrongPhase
    );
    fails!(t.arena.try_settle(&2), Error::WrongPhase);
    assert_eq!(t.money(), (9_000, 9_500, 1_500));
}

#[test]
fn the_challenger_cancels_only_while_nobody_accepted() {
    let t = Arena::new();
    t.create(1, 300);
    t.arena.cancel_duel(&1);
    assert_eq!(t.money(), (START, START, 0));
    fails!(
        t.arena.try_accept_duel(&1, &t.sha("sheet B"), &t.bob),
        Error::AlreadySettled
    );

    t.create(2, 300);
    t.accept(2);
    fails!(t.arena.try_cancel_duel(&2), Error::WrongPhase);
}

#[test]
fn a_forgotten_challenge_expires() {
    let t = Arena::new();
    t.create(1, 300);
    fails!(t.arena.try_refund(&1), Error::DeadlineNotReached);
    t.wait(HOUR + 1);
    fails!(
        t.arena.try_accept_duel(&1, &t.sha("sheet B"), &t.bob),
        Error::DeadlinePassed
    );
    t.arena.refund(&1);
    assert_eq!(t.money(), (START, START, 0));
}

#[test]
fn a_loser_who_leaves_turns_it_into_a_draw() {
    let t = Arena::new();
    t.create(1, 300);
    t.accept(1);
    t.arena.reveal_challenger(&1, &t.text("sheet A"));
    fails!(t.arena.try_refund(&1), Error::DeadlineNotReached);

    t.wait(HOUR + 1);
    t.arena.refund(&1);
    assert_eq!(t.money(), (START, START, 0));
    assert_eq!(t.arena.duel(&1).winner, None);
    fails!(t.arena.try_refund(&1), Error::AlreadySettled);
}

#[test]
fn commit_reveal_claim_and_settle() {
    let t = Arena::new();
    t.create(1, 500);
    t.accept(1);
    assert!(t.arena.duel(&1).seed.is_some());

    fails!(
        t.arena.try_publish_result(&1, &t.alice),
        Error::WrongPhase
    );
    t.reveal_both(1);
    t.arena.publish_result(&1, &t.alice);

    t.wait(DISPUTE);
    fails!(t.arena.try_settle(&1), Error::DeadlineNotReached);
    fails!(t.arena.try_refund(&1), Error::WrongPhase);
    t.wait(1);
    t.arena.settle(&1);
    assert_eq!(t.money(), (10_500, 9_500, 0));
    fails!(t.arena.try_settle(&1), Error::AlreadySettled);
}

#[test]
fn a_late_claim_still_leaves_time_to_dispute_it() {
    let t = Arena::new();
    t.create(1, 500);
    t.accept(1);
    t.reveal_both(1);
    t.wait(HOUR);
    t.arena.publish_result(&1, &t.alice);
    t.wait(DISPUTE);
    t.arena.publish_result(&1, &t.bob);
    assert!(t.arena.duel(&1).contested);
}

#[test]
fn a_disputed_pot_is_never_stuck() {
    let t = Arena::new();
    t.create(1, 150);
    t.accept(1);
    t.reveal_both(1);
    t.arena.publish_result(&1, &t.alice);
    t.arena.publish_result(&1, &t.bob);

    fails!(t.arena.try_refund(&1), Error::DeadlineNotReached);
    t.wait(DISPUTE + 1);
    fails!(t.arena.try_settle(&1), Error::ContestedNeedsConsensus);
    t.arena.refund(&1);
    assert_eq!(t.money(), (START, START, 0));
}

#[test]
fn both_can_agree_on_a_disputed_result() {
    let t = Arena::new();
    t.create(1, 150);
    t.accept(1);
    t.reveal_both(1);
    t.arena.publish_result(&1, &t.alice);
    t.arena.publish_result(&1, &t.bob);
    t.arena.resolve_consensus(&1, &t.bob);
    assert_eq!(t.money(), (9_850, 10_150, 0));
}

#[test]
fn a_changed_sheet_is_rejected() {
    let t = Arena::new();
    t.create(1, 100);
    t.accept(1);
    fails!(
        t.arena.try_reveal_challenger(&1, &t.text("a better sword")),
        Error::HashMismatch
    );
}

#[test]
fn bad_terms_are_rejected() {
    let t = Arena::new();
    let make = |nonce: u64, opponent: &Address, stake: i128| {
        t.arena.try_create_duel(
            &nonce,
            &t.alice,
            opponent,
            &stake,
            &t.sha("sheet A"),
            &t.text("runa/1"),
            &t.sha("rules"),
        )
    };
    fails!(make(1, &t.bob, 0), Error::BadStake);
    fails!(make(1, &t.bob, -5), Error::BadStake);
    fails!(make(1, &t.alice, 5), Error::SameAccount);
    assert!(make(1, &t.bob, 5).is_ok());
    fails!(make(1, &t.bob, 5), Error::NonceTaken);

    let stranger = Address::generate(&t.env);
    fails!(
        t.arena.try_accept_duel(&1, &t.sha("sheet B"), &stranger),
        Error::NotParticipant
    );
    t.accept(1);
    fails!(
        t.arena.try_accept_duel(&1, &t.sha("sheet B"), &t.bob),
        Error::WrongPhase
    );
    fails!(t.arena.try_duel(&9), Error::NoSuchDuel);
}
