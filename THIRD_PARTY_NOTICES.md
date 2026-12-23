# Third-party notices

HALO includes or builds on the work listed here. Each part stays under its own license.

## Design and assets

| Work | By | License | Used for |
|---|---|---|---|
| [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) | The Plus Jakarta Sans Project Authors | SIL Open Font License 1.1 | All text, in the app and in the widgets |
| Solar icon set, "Bold" style | 480 Design | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Glyphs on the You page, recoloured and placed on tiles |
| [Lucide](https://lucide.dev) | Lucide contributors | ISC | Icons across the app |
| Generative Loaders | Kasturi Khanke and contributors | MIT | The "thinking" bars, rebuilt for React Native |
| Time scrubber, [bencho.dev](https://bencho.dev) | Bencho | MIT | Interaction and spring values of the time ruler, rebuilt for React Native |

## On-phone AI model

The optional model is **Gemma 3 1B** by Google, in the GGUF version published by [ggml-org](https://huggingface.co/ggml-org/gemma-3-1b-it-GGUF). It isn't part of this repository or of the app: the phone downloads it from Hugging Face when the user asks for it. Its use is governed by the [Gemma Terms of Use](https://ai.google.dev/gemma/terms).

## Libraries

The packages HALO depends on directly are under the MIT license, except:

| Package | License |
|---|---|
| `drizzle-orm` | Apache-2.0 |
| `lucide-react-native` | ISC |
| `@expo-google-fonts/plus-jakarta-sans` | MIT (code), OFL-1.1 (font) |

The full list, with versions, is in `package.json` and `package-lock.json`.
