// The secret keeper, exactly as PROTOCOL.md describes it. No hardware code here.
#pragma once
#include <stddef.h>
#include <stdint.h>

namespace keeper {

constexpr size_t kMaxLine = 512;       // longest line accepted, not counting the newline
constexpr size_t kMaxReply = 256;      // the longest reply (20 tables) is about 160 bytes
constexpr int kMaxTables = 20;
constexpr int kMaxPlayers = 100;       // per table; the game uses 5 to 9
constexpr uint32_t kDebounceMs = 30;
constexpr uint32_t kVerdictMs = 4000;  // suspense before the verdict is sent

using RandomSource = uint32_t (*)();

// A fair number from 0 to n-1. Plain "random % n" slightly favours low numbers; this does not.
uint32_t fairPick(uint32_t n, RandomSource random);

// Collects bytes into lines. Lines that are too long are dropped whole.
class LineReader {
 public:
  bool push(char c);  // true when line() and length() hold a complete line
  const char* line() const { return buf_; }
  size_t length() const { return done_; }

 private:
  char buf_[kMaxLine];
  size_t len_ = 0;
  size_t done_ = 0;
  bool overflow_ = false;
};

class Keeper {
 public:
  explicit Keeper(RandomSource random) : random_(random) {}

  // Handles one line from the host. Writes the reply (no newline) to out and returns its length,
  // or 0 if there is nothing to send now. out must hold kMaxReply bytes.
  size_t receive(const char* line, size_t len, uint32_t nowMs, char* out);

  // Call often. Returns the verdict's length once its 4 seconds are up, otherwise 0.
  size_t tick(uint32_t nowMs, char* out);

  // Whether the LED should be lit at this moment.
  bool ledOn(uint32_t nowMs) const;
  bool dramatic() const { return mode_ != Mode::Resting; }  // for LEDs that have colours

  static size_t hello(char* out);

 private:
  // Resting until a verdict is asked for, then Suspense, then Told until idle or a new pick.
  enum class Mode : uint8_t { Resting, Suspense, Told };

  RandomSource random_;
  int8_t seats_[kMaxTables] = {};
  int tables_ = 0;  // how many seats are remembered

  Mode mode_ = Mode::Resting;
  uint32_t modeMs_ = 0;
  uint64_t verdictId_ = 0;
  bool guilty_[kMaxTables] = {};
  int accusedTables_ = 0;
};

// Turns a bouncy button into single presses. One held down at start-up counts only after it is let go.
class Button {
 public:
  bool pressed(bool down, uint32_t nowMs);  // call often; true once per press

 private:
  bool raw_ = true;
  bool steady_ = true;
  uint32_t changedMs_ = 0;
};

size_t buttonLine(char* out);

// The LED's light at a moment in each pattern.
bool restingLed(uint32_t ms);
bool suspenseLed(uint32_t ms);

}  // namespace keeper
