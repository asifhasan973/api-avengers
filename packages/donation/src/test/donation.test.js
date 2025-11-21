const assert = require('assert');
const { describe, it } = require('node:test');

// Mock Logic for State Machine
const VALID_TRANSITIONS = {
    CREATED: ['AUTHORIZED', 'FAILED'],
    AUTHORIZED: ['CAPTURED', 'FAILED'],
    CAPTURED: [],
    FAILED: []
};

function isValidTransition(current, next) {
    return VALID_TRANSITIONS[current].includes(next);
}

describe('Donation State Machine', () => {
    it('should allow CREATED -> AUTHORIZED', () => {
        assert.strictEqual(isValidTransition('CREATED', 'AUTHORIZED'), true);
    });

    it('should NOT allow CREATED -> CAPTURED', () => {
        assert.strictEqual(isValidTransition('CREATED', 'CAPTURED'), false);
    });

    it('should allow AUTHORIZED -> CAPTURED', () => {
        assert.strictEqual(isValidTransition('AUTHORIZED', 'CAPTURED'), true);
    });

    it('should NOT allow CAPTURED -> AUTHORIZED', () => {
        assert.strictEqual(isValidTransition('CAPTURED', 'AUTHORIZED'), false);
    });
});
