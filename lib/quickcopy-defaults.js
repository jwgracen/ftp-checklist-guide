// Default Quick Copy library: the lines every officer gets until an admin edits them.
// Admin edits are saved in the database (quickcopy_library) and replace this whole library.
//
// Tokens, filled in from the subject bar and the officer's profile:
//   {name} {first} {last}     subject's full, first and last name (fallback "the subject")
//   {vehicle} {plate}         subject's vehicle and plate (fallback "the vehicle" / "the plate")
//   {him} {his}               pronouns from the He / She / They picker (him/her/them, his/her/their)
//   {officer} {officerfirstname} {officerlast}   the officer's own name, from their profile
//   {rank} {callsign}         the officer's rank and callsign
// A token written with a capital letter ({His}, {Name}) is capitalized.
//
// Writing rules: one chat message per line (keep under ~140 characters), no dashes used as
// pauses, and avoid "{he} is" style sentences so they read right for every pronoun.

export const QC_DEFAULTS = {
  version: 1,
  categories: [
    {
      id: "traffic-stop",
      name: "Traffic Stop",
      icon: "car",
      uses: ["name", "vehicle", "plate"],
      sections: [
        {
          title: "Approach",
          lines: [
            "/me steps out of the patrol car and walks up the driver's side of the {vehicle}, keeping a hand close to the duty belt.",
            "/me taps the rear of the {vehicle} by the taillight on the way past.",
            "/me stops just behind the driver's door pillar and looks over the cabin before speaking.",
          ],
        },
        {
          title: "First contact",
          lines: [
            "Good evening, I'm Officer {officerlast} with the Los Santos Police Department.",
            "Do you know why I pulled you over today?",
            "Is there a reason you were in such a hurry?",
            "Can I get your driver's license, registration and proof of insurance, please?",
            "/me takes the documents from {name} and looks them over.",
            "Is the address on this license still current?",
            "Is this your vehicle?",
            "Anything in the car I should know about? Weapons, drugs, anything like that?",
          ],
        },
        {
          title: "Running checks",
          lines: [
            "Sit tight for me, I'll be right back with you.",
            "/me walks back to the patrol car and climbs into the driver's seat.",
            "/me types {name}'s details into the MDC and checks for warrants and license status.",
            "/me runs the plate {plate} through the MDC.",
          ],
        },
        {
          title: "Issuing the citation",
          lines: [
            "/me fills out the citation on the MDC and prints a copy.",
            "/me walks back up to the {vehicle} with the citation and documents in hand.",
            "Alright {first}, I'm writing you a citation today. I'll go over it with you.",
            "Paying it isn't an admission of guilt. If you want to fight it, you can contest it in court.",
            "/me hands the citation and documents back to {name}.",
          ],
        },
        {
          title: "Ending the stop",
          lines: [
            "That's everything. Drive safe and have a good one.",
            "/me heads back to the patrol car and switches off the emergency lights.",
          ],
        },
      ],
    },
    {
      id: "vehicle-search",
      name: "Vehicle Search",
      icon: "search",
      uses: [],
      sections: [
        {
          title: "Driver's seat and center console",
          lines: [
            "/me leans in through the open driver's door and runs his hands along the seat, pressing down into the cushions and feeling along the seams. He reaches under the seat and sweeps his hand from front to back. He then opens the center console and searches it for any contents stored inside.",
          ],
        },
        {
          title: "Driver's side door and floorboard",
          lines: [
            "/me crouches beside the open driver's door and searches the door pocket for any contents stored inside. He shines his flashlight across the floorboard and up around the pedals. He then flips down the sun visor and checks behind it.",
          ],
        },
        {
          title: "Passenger seat and glove box",
          lines: [
            "/me bends over leaning inside the vehicle, running his hands along the seat and down the gap beside the center console. He reaches underneath the seat and feels around. He then opens the glove box and searches it for any contents stored inside.",
          ],
        },
        {
          title: "Back seats",
          lines: [
            "/me leans inside the vehicle, pushing his fingers down into the gaps between the cushions. He checks inside the pockets behind the front seats. He then shines his flashlight across the rear floorboard and under both front seats.",
          ],
        },
        {
          title: "Trunk",
          lines: [
            "/me bends over, leaning inside the trunk. He shines his flashlight inside, searching for any contents stored within. He then runs his hands along the side panels and into the corners.",
          ],
        },
      ],
    },
    {
      id: "subject-search",
      name: "Subject Search",
      icon: "hand",
      uses: ["name"],
      sections: [
        {
          title: "Pat down for weapons",
          lines: [
            "I'm going to pat you down for weapons. Anything on you that could poke or stick me?",
            "Turn around, interlace your fingers behind your head and spread your feet for me.",
            "/me takes hold of {name}'s interlaced fingers with one hand.",
            "/me pats down {name}'s outer clothing, starting at the collar and working down both arms.",
            "/me pats around {his} waistband and the small of {his} back.",
            "/me pats down both legs, from the thighs down to the ankles.",
            "/do Would any weapons be felt during the pat down?",
          ],
        },
        {
          title: "Full search after arrest",
          lines: [
            "I'm going to search you now. Stay still for me.",
            "/me pulls on a pair of black nitrile gloves.",
            "/me goes through {name}'s jacket pockets, placing everything on the hood of the patrol car.",
            "/me checks {his} front and back pants pockets.",
            "/me runs two fingers around the inside of {his} waistband.",
            "/me checks inside {his} shoes and socks.",
            "/do What would be found on {name}?",
          ],
        },
        {
          title: "Wrap up",
          lines: [
            "/me drops {name}'s belongings into a property bag and seals it.",
            "/me opens the rear door of the patrol car and guides {name} into the back seat, a hand on {his} head.",
            "/me shuts the rear door.",
          ],
        },
      ],
    },
    {
      id: "booking",
      name: "Booking",
      icon: "fingerprint",
      uses: ["name"],
      sections: [
        {
          title: "Arrival and intake",
          lines: [
            "/me pulls the patrol car into the sally port and parks.",
            "/me opens the rear door and helps {name} out by the arm.",
            "/me walks {name} into the booking area.",
            "Stand on the footprints and face the wall for me.",
          ],
        },
        {
          title: "Property",
          lines: [
            "/me takes {name}'s personal belongings and places them into a property bag.",
            "/me writes {name}'s name on the property bag and seals it.",
          ],
        },
        {
          title: "Mugshots",
          lines: [
            "Stand against the wall on the line for me and look straight at the camera.",
            "/me hands {name} the booking placard and has {him} hold it at chest height.",
            "/me snaps a front facing photo of {name}.",
            "Turn to your left.",
            "/me takes a profile photo of {name}'s right side.",
            "Turn to your right.",
            "/me takes a profile photo of {name}'s left side.",
            "/me takes the placard back and uploads the photos to {name}'s booking file.",
          ],
        },
        {
          title: "Fingerprints",
          lines: [
            "Step up to the scanner for me, I'm going to take your prints.",
            "/me takes {name}'s right hand and rolls each fingertip across the LiveScan glass, nail to nail.",
            "/me does the same with {name}'s left hand.",
            "/me presses {his} four fingers flat on the glass, then both thumbs.",
            "/do The scanner beeps as each print is captured and confirmed.",
            "/me submits the prints to the system.",
          ],
        },
        {
          title: "DNA sample",
          lines: [
            "I'm going to take a DNA sample. It's just a cheek swab, it won't hurt.",
            "/me pulls on a fresh pair of gloves and unwraps a sterile buccal swab kit.",
            "Open your mouth for me.",
            "/me rubs the swab firmly along the inside of {name}'s cheek for several seconds.",
            "/me repeats with the second swab on the other cheek.",
            "/me slides both swabs into the collection envelope and seals it.",
            "/me labels the envelope with {name}'s name and booking number.",
          ],
        },
        {
          title: "Holding cell",
          lines: [
            "/me walks {name} down to a holding cell.",
            "/me closes the cell door and removes the handcuffs through the slot.",
          ],
        },
      ],
    },
  ],
};
