#include "keeper.h"

#include <ArduinoJson.h>
#include <string.h>

namespace keeper {

namespace {

constexpr uint64_t kMaxId = 9007199254740991ULL;  // largest whole number JavaScript keeps exactly

// Lets the parser tell us where it stopped, so text after the object can be refused.
struct Input {
  const char* at;
  const char* end;
  int read() { return at < end ? static_cast<unsigned char>(*at++) : -1; }
  size_t readBytes(char* out, size_t n) {
    const size_t left = static_cast<size_t>(end - at);
    if (n > left) n = left;
    memcpy(out, at, n);
    at += n;
    return n;
  }
  bool onlySpaceLeft() const {
    for (const char* p = at; p < end; ++p) {
      if (*p != ' ' && *p != '\t' && *p != '\r') return false;
    }
    return true;
  }
};

// Reads 1 to 20 whole numbers, each within range. Returns how many, or 0 if anything is wrong.
int readNumbers(JsonVariantConst list, int min, int max, int8_t* out) {
  const JsonArrayConst array = list.as<JsonArrayConst>();
  if (array.isNull() || array.size() == 0 || array.size() > kMaxTables) return 0;
  int count = 0;
  for (JsonVariantConst item : array) {
    if (!item.is<int>()) return 0;
    const int value = item.as<int>();
    if (value < min || value > max) return 0;
    out[count++] = static_cast<int8_t>(value);
  }
  return count;
}

}  // namespace

uint32_t fairPick(uint32_t n, RandomSource random) {
  if (n < 2) return 0;
  // Throw away the few values left over when 2^32 does not divide evenly by n.
  const uint32_t leftover = (0u - n) % n;
  uint32_t value;
  do {
    value = random();
  } while (value < leftover);
  return value % n;
}

bool LineReader::push(char c) {
  if (c == '\n') {
    done_ = overflow_ ? 0 : len_;
    len_ = 0;
    overflow_ = false;
    return done_ > 0;
  }
  if (len_ == kMaxLine) {
    overflow_ = true;
  } else {
    buf_[len_++] = c;
  }
  return false;
}

size_t Keeper::hello(char* out) {
  constexpr char kHello[] = "{\"e\":\"hello\",\"name\":\"hexaloom\",\"v\":2}";
  memcpy(out, kHello, sizeof(kHello));
  return sizeof(kHello) - 1;
}

size_t Keeper::receive(const char* line, size_t len, uint32_t nowMs, char* out) {
  if (line == nullptr || len == 0 || len > kMaxLine) return 0;
  JsonDocument doc;
  Input input{line, line + len};
  if (deserializeJson(doc, input, DeserializationOption::NestingLimit(3))) return 0;
  if (!doc.is<JsonObject>() || !input.onlySpaceLeft()) return 0;
  const char* command = doc["c"];
  if (command == nullptr) return 0;

  if (strcmp(command, "hello") == 0) return hello(out);

  if (strcmp(command, "idle") == 0) {
    mode_ = Mode::Resting;  // also calls off a verdict that has not been sent yet
    modeMs_ = nowMs;
    return 0;
  }

  if (!doc["id"].is<uint64_t>()) return 0;
  const uint64_t id = doc["id"];
  if (id > kMaxId) return 0;
  int8_t numbers[kMaxTables];

  if (strcmp(command, "pick") == 0) {
    const int count = readNumbers(doc["tables"], 1, kMaxPlayers, numbers);
    if (count == 0) return 0;
    JsonDocument reply;
    reply["e"] = "pick";
    reply["id"] = id;
    JsonArray seats = reply["seats"].to<JsonArray>();
    for (int i = 0; i < count; ++i) {
      seats_[i] = static_cast<int8_t>(fairPick(static_cast<uint32_t>(numbers[i]), random_));
      seats.add(seats_[i]);
    }
    tables_ = count;
    mode_ = Mode::Resting;
    modeMs_ = nowMs;
    return serializeJson(reply, out, kMaxReply);
  }

  if (strcmp(command, "verdict") == 0) {
    const int count = readNumbers(doc["accused"], -1, kMaxPlayers - 1, numbers);
    if (count == 0) return 0;
    if (mode_ == Mode::Suspense && id == verdictId_) return 0;  // a repeat must not restart the wait
    for (int i = 0; i < count; ++i) {
      // With nothing remembered (after a reset) nobody is guilty, and the server's record wins.
      guilty_[i] = i < tables_ && numbers[i] == seats_[i];
    }
    accusedTables_ = count;
    verdictId_ = id;
    mode_ = Mode::Suspense;
    modeMs_ = nowMs;
  }
  return 0;
}

size_t Keeper::tick(uint32_t nowMs, char* out) {
  if (mode_ != Mode::Suspense || nowMs - modeMs_ < kVerdictMs) return 0;
  mode_ = Mode::Told;
  JsonDocument reply;
  reply["e"] = "verdict";
  reply["id"] = verdictId_;
  JsonArray guilty = reply["guilty"].to<JsonArray>();
  for (int i = 0; i < accusedTables_; ++i) guilty.add(guilty_[i]);
  return serializeJson(reply, out, kMaxReply);
}

bool Keeper::ledOn(uint32_t nowMs) const {
  const uint32_t ms = nowMs - modeMs_;
  switch (mode_) {
    case Mode::Suspense: return suspenseLed(ms);
    case Mode::Told: return true;
    default: return restingLed(ms);
  }
}

bool Button::pressed(bool down, uint32_t nowMs) {
  if (down != raw_) {
    raw_ = down;
    changedMs_ = nowMs;
  }
  if (raw_ == steady_ || nowMs - changedMs_ < kDebounceMs) return false;
  steady_ = raw_;
  return steady_;
}

size_t buttonLine(char* out) {
  constexpr char kButton[] = "{\"e\":\"button\"}";
  memcpy(out, kButton, sizeof(kButton));
  return sizeof(kButton) - 1;
}

bool restingLed(uint32_t ms) { return ms % 3000 < 120; }  // a short wink every 3 seconds

bool suspenseLed(uint32_t ms) {
  if (ms >= kVerdictMs) return true;
  // Blinks per second climb steadily from 1 to 12. Half-blinks so far is twice the area under that.
  const float t = ms / 1000.0f;
  const float total = kVerdictMs / 1000.0f;
  const float halfBlinks = 2.0f * (1.0f * t + (12.0f - 1.0f) * t * t / (2.0f * total));
  return static_cast<int>(halfBlinks) % 2 == 0;
}

}  // namespace keeper
