# Misstep

**Find the rule behind the wrong answer.** Photograph a maths worksheet and Misstep works out which misconception produced a child's mistakes, replays their thinking step by step, and gives the teacher a way to fix it.

**[Try it in your browser](https://krtx-dev.github.io/misstep/)**. No login, no API key, no upload. **[Watch the 2-minute demo](https://youtu.be/DMNvhdz9z94)**.

Built for ForgeHacks December 2026, AI + Education track.

![A scanned worksheet, diagnosed](docs/scan.png)

## The problem

A child writes 322 − 157 = 235. A red cross says "wrong". It doesn't say that the child took the smaller digit from the larger in every column, and will do it again tomorrow on every sum that needs borrowing.

Finding that rule takes an expert a few minutes per child. A teacher with forty books doesn't have those minutes, so the whole class gets the same lesson again. In rural India, [ASER 2024](https://asercentre.org/wp-content/uploads/2022/12/ASER-2024-National-findings.pdf) found that only 33.7% of Class 3 children could do a subtraction problem.

## Try it in two minutes

1. **[Scan Asha's sheet](https://krtx-dev.github.io/misstep/#scan/asha)**. Click any answer to replay how she got it. Then try Meera, whose mistakes are only slips, and see that Misstep says so.
2. **[Try to fool the interview](https://krtx-dev.github.io/misstep/#interview)**. Pick a secret rule, handwrite the answers that child would give, and watch it work out your rule.
3. **[Open the class view](https://krtx-dev.github.io/misstep/#class)** to see 26 children sorted into four short lessons.

You can also print a sheet from the Scan page, fill it in by hand and photograph it.

## How it works

![Rules predict answers, the CNN reads digits, and the page decides](docs/how-it-works.jpg)

```mermaid
flowchart LR
  P[Photo] --> G[Find page<br/>4 squares, homography,<br/>checksummed code]
  G --> C[CNN<br/>10 probabilities<br/>per digit]
  C --> B[Bayesian diagnosis]
  L[29 misconceptions<br/>as runnable programs] --> B
  B --> V[Verdict, replay,<br/>teaching steps]
  B -->|what is still possible| Q[Pick the question with<br/>the most information]
  Q --> A[Next answer] --> C
  B --> K[Class groups]
```

- **Misconceptions are programs** ([`js/bugs.js`](js/bugs.js)). Each one runs the written method with one step changed, so it predicts the exact wrong answer to any problem and can explain each step.
- **The digit reader** ([`training/train.py`](training/train.py), [`js/vision.js`](js/vision.js)) is a 59,034-parameter CNN trained for this project. It is stored as 58 KB of 8-bit weights and runs on plain typed arrays, with no ML library.
- **Reading and diagnosis are one inference** ([`js/engine.js`](js/engine.js)). The digit probabilities feed the likelihood directly, along with unknown slip and consistency rates. A smudge that could be a 1 or a 7 is settled by the rest of the page.
- **Questions are chosen by expected information gain.** Printed sheets are designed the same way: every pair of rules in the library gives a different answer somewhere on the page.
- **It is allowed to say no.** "Slips only", "no single rule" and "not sure yet" are real outcomes, and a rule is only named if it explains most of the mistakes.

## Results

All of these use simulated children, so they measure the software and not classroom effect. Photos are printed sheets filled with MNIST *test* digits, which the model never trained on, then given perspective, uneven light, blur, noise and JPEG compression.

| Test | Result |
|---|---|
| Sheet found in the photo | 160 of 160 |
| Whole answers read correctly, CNN alone | 97.7% |
| Whole answers read correctly, with the diagnosis helping | 99.3% |
| Right misconception named from a photo | 143 of 145 |
| Wrong misconception named from a photo | 0 of 145 |
| Children with no misconception given one, from a photo | 0 of 15 |
| Right rule on top after 3 questions, chosen by Misstep | 97.0% |
| Right rule on top after 3 questions, chosen at random | 70.7% |
| Child follows a rule *outside* the library, and a similar one is named | 6.4% |

It also gives the right diagnosis for four answers from a real student published in the CHI 2018 study below ([test](test/engine.test.js)).

## Limits

- Not yet tried with real children in a classroom. That is the next step.
- MNIST is mostly adult and teenage handwriting. Young children's digits may be harder.
- In Feldman et al.'s data, 13% of problem sets with a mistake showed one clear misconception. Many mistakes are something else, which is why Misstep has other verdicts.
- It covers addition, subtraction and multiplication by one digit, on its own printed sheets.

## Run it

```sh
python3 -m http.server 8000     # then open http://localhost:8000
npm test                        # no dependencies to install
npm run eval                    # simulated children, about a minute
```

To repeat the photo test: `node eval/photos/make.mjs DIR`, render each HTML file in `DIR` to a 1680×2376 PNG with headless Chrome, `python eval/photos/make.py DIR mnist.npz`, then `node eval/photos/score.mjs DIR`.

## Credits

Research: Brown and Burton (1978), *Diagnostic models for procedural bugs in basic mathematical skills*. VanLehn (1982), *Bugs are not enough*. Ashlock, *Error Patterns in Computation*. Feldman et al. (2018), [*Automatic Diagnosis of Students' Misconceptions in K-8 Mathematics*](https://microsoft.com/en-us/research/uploads/prod/2018/01/chi2018-mathEducation.pdf).

Data: [MNIST](https://storage.googleapis.com/tensorflow/tf-keras-datasets/mnist.npz). Fonts: Atkinson Hyperlegible Next and Patrick Hand (SIL OFL).

Everything here was made during the hackathon. The code was written with Claude Code. The app itself calls no outside AI service.

MIT licence.
