// Freestanding entry point for the original tracker and instruments.
// Targets wasm32. The only imports are the scalar math functions below.
using int16_t = short;
using uint8_t = unsigned char;
using uint32_t = unsigned;
using int32_t = int;
extern "C" {
  float sinf(float), cosf(float), expf(float), exp2f(float), powf(float,float);
  double fmod(double,double);
}
#define sqrtf __builtin_sqrtf
#define fabsf __builtin_fabsf
#define floorf __builtin_floorf
#define fmaxf __builtin_fmaxf
enum { SR = 44100 };
#include "../src/synth_d.inc"

extern "C" int16_t *render() {
  static int16_t stereo[2*N];
  synth(stereo);
  return stereo;
}
