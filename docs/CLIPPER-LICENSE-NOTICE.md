Third-party geometry dependency

Home Designer loads ClipperLib 6.4.2 from jsDelivr:
https://cdn.jsdelivr.net/npm/clipper-lib@6.4.2/clipper.js

ClipperLib is a JavaScript port of Angus Johnson's Clipper polygon clipping and offsetting library.
It is distributed under the Boost Software License 1.0. See:
https://github.com/junmer/clipper-lib
https://www.boost.org/LICENSE_1_0.txt

The geometry engine performs 2D polygon offsets and boolean operations. Its use does not make this application a certified CAD/BIM, survey, structural, or construction-documentation system.
