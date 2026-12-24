import { Font } from '@react-pdf/renderer';
import inter400Normal from '../../fonts/inter/inter-latin-400-normal.woff';
import inter400Italic from '../../fonts/inter/inter-latin-400-italic.woff';
import inter700Normal from '../../fonts/inter/inter-latin-700-normal.woff';
import inter700Italic from '../../fonts/inter/inter-latin-700-italic.woff';
import lato400Normal from '../../fonts/lato/lato-latin-400-normal.woff';
import lato400Italic from '../../fonts/lato/lato-latin-400-italic.woff';
import lato700Normal from '../../fonts/lato/lato-latin-700-normal.woff';
import lato700Italic from '../../fonts/lato/lato-latin-700-italic.woff';
import sourceSans3400Normal from '../../fonts/source-sans-3/source-sans-3-latin-400-normal.woff';
import sourceSans3400Italic from '../../fonts/source-sans-3/source-sans-3-latin-400-italic.woff';
import sourceSans3700Normal from '../../fonts/source-sans-3/source-sans-3-latin-700-normal.woff';
import sourceSans3700Italic from '../../fonts/source-sans-3/source-sans-3-latin-700-italic.woff';
import notoSans400Normal from '../../fonts/noto-sans/noto-sans-latin-400-normal.woff';
import notoSans400Italic from '../../fonts/noto-sans/noto-sans-latin-400-italic.woff';
import notoSans700Normal from '../../fonts/noto-sans/noto-sans-latin-700-normal.woff';
import notoSans700Italic from '../../fonts/noto-sans/noto-sans-latin-700-italic.woff';
import notoSerif400Normal from '../../fonts/noto-serif/noto-serif-latin-400-normal.woff';
import notoSerif400Italic from '../../fonts/noto-serif/noto-serif-latin-400-italic.woff';
import notoSerif700Normal from '../../fonts/noto-serif/noto-serif-latin-700-normal.woff';
import notoSerif700Italic from '../../fonts/noto-serif/noto-serif-latin-700-italic.woff';
import roboto400Normal from '../../fonts/roboto/roboto-latin-400-normal.woff';
import roboto400Italic from '../../fonts/roboto/roboto-latin-400-italic.woff';
import roboto700Normal from '../../fonts/roboto/roboto-latin-700-normal.woff';
import roboto700Italic from '../../fonts/roboto/roboto-latin-700-italic.woff';
import ebGaramond400Normal from '../../fonts/eb-garamond/eb-garamond-latin-400-normal.woff';
import ebGaramond400Italic from '../../fonts/eb-garamond/eb-garamond-latin-400-italic.woff';
import ebGaramond700Normal from '../../fonts/eb-garamond/eb-garamond-latin-700-normal.woff';
import ebGaramond700Italic from '../../fonts/eb-garamond/eb-garamond-latin-700-italic.woff';
import libreBaskerville400Normal from '../../fonts/libre-baskerville/libre-baskerville-latin-400-normal.woff';
import libreBaskerville400Italic from '../../fonts/libre-baskerville/libre-baskerville-latin-400-italic.woff';
import libreBaskerville700Normal from '../../fonts/libre-baskerville/libre-baskerville-latin-700-normal.woff';
import libreBaskerville700Italic from '../../fonts/libre-baskerville/libre-baskerville-latin-700-italic.woff';
import notoSansExtended400Normal from '../../fonts/noto-sans/noto-sans-latin-ext-400-normal.woff';
import notoSansExtended400Italic from '../../fonts/noto-sans/noto-sans-latin-ext-400-italic.woff';
import notoSansExtended700Normal from '../../fonts/noto-sans/noto-sans-latin-ext-700-normal.woff';
import notoSansExtended700Italic from '../../fonts/noto-sans/noto-sans-latin-ext-700-italic.woff';

Font.register({ family: 'Inter', fonts: [
  { src: inter400Normal, fontWeight: 400, fontStyle: 'normal' },
  { src: inter400Italic, fontWeight: 400, fontStyle: 'italic' },
  { src: inter700Normal, fontWeight: 700, fontStyle: 'normal' },
  { src: inter700Italic, fontWeight: 700, fontStyle: 'italic' },
] });
Font.register({ family: 'Lato', fonts: [
  { src: lato400Normal, fontWeight: 400, fontStyle: 'normal' },
  { src: lato400Italic, fontWeight: 400, fontStyle: 'italic' },
  { src: lato700Normal, fontWeight: 700, fontStyle: 'normal' },
  { src: lato700Italic, fontWeight: 700, fontStyle: 'italic' },
] });
Font.register({ family: 'Source Sans 3', fonts: [
  { src: sourceSans3400Normal, fontWeight: 400, fontStyle: 'normal' },
  { src: sourceSans3400Italic, fontWeight: 400, fontStyle: 'italic' },
  { src: sourceSans3700Normal, fontWeight: 700, fontStyle: 'normal' },
  { src: sourceSans3700Italic, fontWeight: 700, fontStyle: 'italic' },
] });
Font.register({ family: 'Noto Sans', fonts: [
  { src: notoSans400Normal, fontWeight: 400, fontStyle: 'normal' },
  { src: notoSans400Italic, fontWeight: 400, fontStyle: 'italic' },
  { src: notoSans700Normal, fontWeight: 700, fontStyle: 'normal' },
  { src: notoSans700Italic, fontWeight: 700, fontStyle: 'italic' },
] });
Font.register({ family: 'Noto Serif', fonts: [
  { src: notoSerif400Normal, fontWeight: 400, fontStyle: 'normal' },
  { src: notoSerif400Italic, fontWeight: 400, fontStyle: 'italic' },
  { src: notoSerif700Normal, fontWeight: 700, fontStyle: 'normal' },
  { src: notoSerif700Italic, fontWeight: 700, fontStyle: 'italic' },
] });
Font.register({ family: 'Roboto', fonts: [
  { src: roboto400Normal, fontWeight: 400, fontStyle: 'normal' },
  { src: roboto400Italic, fontWeight: 400, fontStyle: 'italic' },
  { src: roboto700Normal, fontWeight: 700, fontStyle: 'normal' },
  { src: roboto700Italic, fontWeight: 700, fontStyle: 'italic' },
] });
Font.register({ family: 'EB Garamond', fonts: [
  { src: ebGaramond400Normal, fontWeight: 400, fontStyle: 'normal' },
  { src: ebGaramond400Italic, fontWeight: 400, fontStyle: 'italic' },
  { src: ebGaramond700Normal, fontWeight: 700, fontStyle: 'normal' },
  { src: ebGaramond700Italic, fontWeight: 700, fontStyle: 'italic' },
] });
Font.register({ family: 'Libre Baskerville', fonts: [
  { src: libreBaskerville400Normal, fontWeight: 400, fontStyle: 'normal' },
  { src: libreBaskerville400Italic, fontWeight: 400, fontStyle: 'italic' },
  { src: libreBaskerville700Normal, fontWeight: 700, fontStyle: 'normal' },
  { src: libreBaskerville700Italic, fontWeight: 700, fontStyle: 'italic' },
] });
Font.register({ family: 'Noto Sans Extended', fonts: [
  { src: notoSansExtended400Normal, fontWeight: 400, fontStyle: 'normal' },
  { src: notoSansExtended400Italic, fontWeight: 400, fontStyle: 'italic' },
  { src: notoSansExtended700Normal, fontWeight: 700, fontStyle: 'normal' },
  { src: notoSansExtended700Italic, fontWeight: 700, fontStyle: 'italic' },
] });
Font.registerHyphenationCallback(word => word.length > 22 ? (word.match(/.{1,8}/gu) ?? [word]) : [word]);

