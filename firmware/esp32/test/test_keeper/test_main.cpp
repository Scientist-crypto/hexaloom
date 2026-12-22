// Runs on the computer: pio test -e native
#include <keeper.h>
#include <string.h>
#include <unity.h>

#include <string>

using namespace keeper;

static uint32_t state = 1;
static uint32_t testRandom() {  // splitmix32: repeatable, and good enough to check fairness
  uint32_t z = (state += 0x9E3779B9u);
  z = (z ^ (z >> 16)) * 0x85EBCA6Bu;
  z = (z ^ (z >> 13)) * 0xC2B2AE35u;
  return z ^ (z >> 16);
}

static const uint32_t* script;
static uint32_t scripted() { return *script++; }

void setUp() { state = 1; }
void tearDown() {}

static std::string ask(Keeper& k, const std::string& line, uint32_t now = 0) {
  char out[kMaxReply];
  return std::string(out, k.receive(line.data(), line.size(), now, out));
}
static std::string tick(Keeper& k, uint32_t now) {
  char out[kMaxReply];
  return std::string(out, k.tick(now, out));
}
#define SAME(want, got) TEST_ASSERT_EQUAL_STRING(want, (got).c_str())

static const char kHello[] = "{\"e\":\"hello\",\"name\":\"hexaloom\",\"v\":2}";

void test_hello() {
  Keeper k(testRandom);
  SAME(kHello, ask(k, "{\"c\":\"hello\"}"));
  SAME(kHello, ask(k, " {\"x\":[1,2], \"c\" : \"hello\"} \r"));
}

void test_pick_and_verdict_match_contract() {
  Keeper k(scripted);
  const uint32_t values[] = {600003, 700000};  // 3 at a table of 6, 0 at a table of 7
  script = values;
  SAME("{\"e\":\"pick\",\"id\":1,\"seats\":[3,0]}", ask(k, "{\"c\":\"pick\",\"id\":1,\"tables\":[6,7]}"));
  SAME("", ask(k, "{\"c\":\"verdict\",\"id\":2,\"accused\":[3,-1]}", 1000));
  SAME("", tick(k, 4999));
  SAME("{\"e\":\"verdict\",\"id\":2,\"guilty\":[true,false]}", tick(k, 5000));
  SAME("", tick(k, 5001));  // sent once only
  // Still remembered until the next pick.
  ask(k, "{\"c\":\"verdict\",\"id\":3,\"accused\":[0,0]}", 6000);
  SAME("{\"e\":\"verdict\",\"id\":3,\"guilty\":[false,true]}", tick(k, 10000));
}

void test_largest_messages_fit() {
  Keeper k(scripted);
  uint32_t high[20];
  for (uint32_t& v : high) v = 4294967199u;  // 99 at a table of 100
  script = high;
  std::string tables, seats, accused, guilty;
  for (int i = 0; i < 20; ++i) {
    const char* comma = i ? "," : "";
    tables += std::string(comma) + "100";
    seats += std::string(comma) + "99";
    accused += std::string(comma) + "-1";
    guilty += std::string(comma) + "false";
  }
  const std::string id = "9007199254740991";
  SAME(("{\"e\":\"pick\",\"id\":" + id + ",\"seats\":[" + seats + "]}").c_str(),
       ask(k, "{\"c\":\"pick\",\"id\":" + id + ",\"tables\":[" + tables + "]}"));
  ask(k, "{\"c\":\"verdict\",\"id\":" + id + ",\"accused\":[" + accused + "]}");
  SAME(("{\"e\":\"verdict\",\"id\":" + id + ",\"guilty\":[" + guilty + "]}").c_str(), tick(k, 4000));
}

void test_bad_lines_are_ignored() {
  Keeper k(testRandom);
  const std::string good = ask(k, "{\"c\":\"pick\",\"id\":1,\"tables\":[1,1]}");
  SAME("{\"e\":\"pick\",\"id\":1,\"seats\":[0,0]}", good);
  const char* bad[] = {
      "", " ", "hello", "{", "{}", "[]", "null", "\"hello\"", "{\"c\":5}", "{\"c\":\"HELLO\"}",
      "{\"c\":\"nope\"}", "{\"e\":\"hello\"}", "{\"c\":\"hello\"", "{\"c\":\"hello\"}x",
      "{\"c\":\"hello\"}{\"c\":\"hello\"}", "[{\"c\":\"hello\"}]",
      "rst:0x1 (POWERON_RESET),boot:0x13 (SPI_FAST_FLASH_BOOT)",
      "{\"c\":\"pick\"}", "{\"c\":\"pick\",\"id\":1}", "{\"c\":\"pick\",\"tables\":[6]}",
      "{\"c\":\"pick\",\"id\":1,\"tables\":[]}", "{\"c\":\"pick\",\"id\":1,\"tables\":6}",
      "{\"c\":\"pick\",\"id\":1,\"tables\":[0]}", "{\"c\":\"pick\",\"id\":1,\"tables\":[-6]}",
      "{\"c\":\"pick\",\"id\":1,\"tables\":[101]}", "{\"c\":\"pick\",\"id\":1,\"tables\":[6.5]}",
      "{\"c\":\"pick\",\"id\":1,\"tables\":[\"6\"]}", "{\"c\":\"pick\",\"id\":1,\"tables\":[6,null]}",
      "{\"c\":\"pick\",\"id\":1,\"tables\":[true]}", "{\"c\":\"pick\",\"id\":1,\"tables\":[[6]]}",
      "{\"c\":\"pick\",\"id\":1,\"tables\":[4294967302]}",
      "{\"c\":\"pick\",\"id\":-1,\"tables\":[6]}", "{\"c\":\"pick\",\"id\":\"1\",\"tables\":[6]}",
      "{\"c\":\"pick\",\"id\":1.5,\"tables\":[6]}", "{\"c\":\"pick\",\"id\":9007199254740992,\"tables\":[6]}",
      "{\"c\":\"pick\",\"id\":1,\"tables\":[6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6]}",
      "{\"c\":\"verdict\",\"id\":2,\"accused\":[-2,0]}", "{\"c\":\"verdict\",\"id\":2,\"accused\":[]}",
      "{\"c\":\"verdict\",\"id\":2}", "{\"c\":\"verdict\",\"accused\":[0]}",
  };
  for (const char* line : bad) {
    TEST_ASSERT_EQUAL_STRING_MESSAGE("", ask(k, line).c_str(), line);
    TEST_ASSERT_FALSE_MESSAGE(k.dramatic(), line);
  }
  char out[kMaxReply];
  TEST_ASSERT_EQUAL(0, k.receive(nullptr, 5, 0, out));
  SAME("", ask(k, std::string("{\"c\":\"hello\"}\0x", 15)));
  // None of that disturbed the remembered seats.
  ask(k, "{\"c\":\"verdict\",\"id\":2,\"accused\":[0,0]}");
  SAME("{\"e\":\"verdict\",\"id\":2,\"guilty\":[true,true]}", tick(k, 4000));
}

void test_damaged_lines_never_break_it() {
  Keeper k(testRandom);
  const std::string base = "{\"c\":\"pick\",\"id\":1,\"tables\":[6,7,8]}";
  for (int n = 0; n < 100000; ++n) {
    std::string line = base;
    for (int i = 0; i < 3; ++i) line[testRandom() % line.size()] = static_cast<char>(testRandom());
    const std::string reply = ask(k, line);
    TEST_ASSERT_TRUE(reply.empty() || reply.compare(0, 12, "{\"e\":\"pick\",") == 0);
  }
}

void test_verdict_after_reset_or_with_wrong_table_count() {
  Keeper k(testRandom);
  ask(k, "{\"c\":\"verdict\",\"id\":7,\"accused\":[0,-1]}");
  SAME("{\"e\":\"verdict\",\"id\":7,\"guilty\":[false,false]}", tick(k, 4000));
  ask(k, "{\"c\":\"pick\",\"id\":8,\"tables\":[1]}");
  ask(k, "{\"c\":\"verdict\",\"id\":9,\"accused\":[0,0]}");
  SAME("{\"e\":\"verdict\",\"id\":9,\"guilty\":[true,false]}", tick(k, 4000));
}

void test_commands_during_suspense() {
  Keeper k(testRandom);
  const char pick[] = "{\"c\":\"pick\",\"id\":1,\"tables\":[1]}";
  const char verdict[] = "{\"c\":\"verdict\",\"id\":2,\"accused\":[0]}";
  ask(k, pick);
  ask(k, verdict, 0);
  SAME(kHello, ask(k, "{\"c\":\"hello\"}", 1000));  // answered at once, verdict still coming
  ask(k, verdict, 3000);                            // a repeat does not restart the wait
  SAME("{\"e\":\"verdict\",\"id\":2,\"guilty\":[true]}", tick(k, 4000));

  ask(k, verdict, 5000);
  ask(k, "{\"c\":\"idle\"}", 6000);  // called off
  TEST_ASSERT_FALSE(k.dramatic());
  SAME("", tick(k, 9000));

  ask(k, verdict, 10000);
  TEST_ASSERT_TRUE(ask(k, pick, 11000).size() > 0);  // new game replaces it
  SAME("", tick(k, 14000));

  ask(k, verdict, 20000);
  ask(k, "{\"c\":\"verdict\",\"id\":3,\"accused\":[-1]}", 22000);  // a newer one takes over
  SAME("", tick(k, 24000));
  SAME("{\"e\":\"verdict\",\"id\":3,\"guilty\":[false]}", tick(k, 26000));
}

void test_clock_wraparound() {
  Keeper k(testRandom);
  ask(k, "{\"c\":\"verdict\",\"id\":1,\"accused\":[0]}", 0xFFFFFF00u);
  SAME("", tick(k, 0xFFFFFF00u + 3999));
  TEST_ASSERT_TRUE(tick(k, 0xFFFFFF00u + 4000).size() > 0);
}

void test_every_seat_is_equally_likely() {
  for (uint32_t n = 5; n <= 8; ++n) {
    int counts[8] = {};
    const int draws = 80000;
    for (int i = 0; i < draws; ++i) {
      const uint32_t seat = fairPick(n, testRandom);
      TEST_ASSERT_TRUE(seat < n);
      ++counts[seat];
    }
    double chi = 0;
    const double want = static_cast<double>(draws) / n;
    for (uint32_t s = 0; s < n; ++s) chi += (counts[s] - want) * (counts[s] - want) / want;
    TEST_ASSERT_TRUE_MESSAGE(chi < 24.3, "seats are not evenly picked");  // 0.1% limit for n = 8
  }
}

void test_leftover_values_are_redrawn() {
  // 2^32 leaves 4 over when divided by 6, so 0 to 3 must be thrown away.
  const uint32_t values[] = {0, 3, 4, 4294967295u};
  script = values;
  TEST_ASSERT_EQUAL(4, fairPick(6, scripted));
  TEST_ASSERT_EQUAL(3, fairPick(6, scripted));
  const uint32_t zero[] = {0};
  script = zero;
  TEST_ASSERT_EQUAL(0, fairPick(8, scripted));  // 8 divides evenly, nothing is thrown away
}

void test_line_reader() {
  LineReader r;
  auto feed = [&](const std::string& s) {
    int lines = 0;
    for (char c : s) lines += r.push(c);
    return lines;
  };
  TEST_ASSERT_EQUAL(1, feed("abc\n"));
  SAME("abc", std::string(r.line(), r.length()));
  TEST_ASSERT_EQUAL(0, feed("\n\n"));
  TEST_ASSERT_EQUAL(1, feed(std::string(512, 'x') + "\n"));
  TEST_ASSERT_EQUAL(512, r.length());
  TEST_ASSERT_EQUAL(0, feed(std::string(513, 'x') + "\n"));
  TEST_ASSERT_EQUAL(0, feed(std::string(100000, 'x')));
  TEST_ASSERT_EQUAL(0, feed("{\"c\":\"hello\"}\n"));  // tail of the overlong line
  TEST_ASSERT_EQUAL(1, feed("ok\n"));
  SAME("ok", std::string(r.line(), r.length()));
}

void test_suspense_blinks_faster_and_faster() {
  int changes = 0;
  uint32_t last = 0, gap = 100000;
  for (uint32_t ms = 1; ms < kVerdictMs; ++ms) {
    if (suspenseLed(ms) == suspenseLed(ms - 1)) continue;
    TEST_ASSERT_TRUE(ms - last <= gap + 1);  // 1 ms of rounding
    gap = ms - last;
    last = ms;
    ++changes;
  }
  TEST_ASSERT_TRUE(changes > 40);
  TEST_ASSERT_TRUE(gap >= 35 && gap <= 50);  // still visible at its fastest
}

void test_led_follows_the_game() {
  Keeper k(testRandom);
  TEST_ASSERT_TRUE(k.ledOn(0));
  TEST_ASSERT_FALSE(k.ledOn(1500));
  TEST_ASSERT_TRUE(k.ledOn(3000));
  ask(k, "{\"c\":\"verdict\",\"id\":1,\"accused\":[0]}", 5000);
  TEST_ASSERT_TRUE(k.dramatic());
  tick(k, 9000);
  for (uint32_t t = 9000; t < 20000; t += 100) TEST_ASSERT_TRUE(k.ledOn(t));  // stays lit
  ask(k, "{\"c\":\"idle\"}", 20000);
  TEST_ASSERT_FALSE(k.dramatic());
  TEST_ASSERT_FALSE(k.ledOn(21000));
}

void test_button_presses_count_once() {
  Button b;
  auto hold = [&](bool down, uint32_t from, uint32_t to) {
    int presses = 0;
    for (uint32_t t = from; t < to; ++t) presses += b.pressed(down, t);
    return presses;
  };
  TEST_ASSERT_EQUAL(0, hold(true, 0, 500));  // held while plugging in
  TEST_ASSERT_EQUAL(0, hold(false, 500, 1000));
  TEST_ASSERT_EQUAL(0, hold(true, 1000, 1010));  // too short to be a finger
  TEST_ASSERT_EQUAL(0, hold(false, 1010, 1200));
  for (uint32_t t = 1200; t < 1220; ++t) TEST_ASSERT_FALSE(b.pressed(t % 2, t));  // bouncing
  TEST_ASSERT_EQUAL(1, hold(true, 1220, 5000));
  TEST_ASSERT_EQUAL(0, hold(false, 5000, 5100));
  TEST_ASSERT_EQUAL(1, hold(true, 5100, 5200));
  char out[kMaxReply];
  SAME("{\"e\":\"button\"}", std::string(out, buttonLine(out)));
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_hello);
  RUN_TEST(test_pick_and_verdict_match_contract);
  RUN_TEST(test_largest_messages_fit);
  RUN_TEST(test_bad_lines_are_ignored);
  RUN_TEST(test_damaged_lines_never_break_it);
  RUN_TEST(test_verdict_after_reset_or_with_wrong_table_count);
  RUN_TEST(test_commands_during_suspense);
  RUN_TEST(test_clock_wraparound);
  RUN_TEST(test_every_seat_is_equally_likely);
  RUN_TEST(test_leftover_values_are_redrawn);
  RUN_TEST(test_line_reader);
  RUN_TEST(test_suspense_blinks_faster_and_faster);
  RUN_TEST(test_led_follows_the_game);
  RUN_TEST(test_button_presses_count_once);
  return UNITY_END();
}
