"""Tests for tools/xpf-convert.py. Run: python3 -m unittest discover tools"""

import importlib.util
import unittest
from pathlib import Path

TOOLS = Path(__file__).parent
spec = importlib.util.spec_from_file_location("xpf_convert", TOOLS / "xpf-convert.py")
xpf_convert = importlib.util.module_from_spec(spec)
spec.loader.exec_module(xpf_convert)

FIXTURE = TOOLS / "fixtures" / "sample-acid-bass.xpf"


class ConvertTest(unittest.TestCase):
    def test_converts_the_sample_preset(self):
        result = xpf_convert.convert(FIXTURE)
        patch = result["patch"]
        self.assertEqual(patch["name"], "Sample Acid Bass")
        # Two detuned saws an octave down -> fat saw, spread from detune.
        self.assertEqual(patch["wave"], "fatsawtooth")
        self.assertEqual(patch["spread"], 6)
        self.assertEqual(patch["octave"], -1)
        # Envelope and filter come straight from elvol/eldata/elcut.
        self.assertEqual(patch["attack"], 0.002)
        self.assertEqual(patch["decay"], 0.18)
        self.assertEqual(patch["sustain"], 0.35)
        self.assertEqual(patch["cutoff"], 600)
        self.assertGreater(patch["resonance"], 10)
        self.assertEqual(patch["filterEnv"], 3.6)
        # Effect-chain hints.
        self.assertEqual(patch["drive"], 0.4)
        self.assertEqual(patch["delay"], 0.35)

    def test_emits_typescript_patch_line(self):
        line = xpf_convert.to_typescript(xpf_convert.convert(FIXTURE))
        self.assertTrue(line.startswith('patch("Sample Acid Bass", {'))

    def test_rejects_non_lmms_xml(self):
        bogus = TOOLS / "fixtures" / "bogus.xml"
        bogus.write_text("<not-lmms/>")
        try:
            with self.assertRaises(ValueError):
                xpf_convert.convert(bogus)
        finally:
            bogus.unlink()


if __name__ == "__main__":
    unittest.main()
