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
      uses: ["name", "vehicle", "plate"],
      sections: [
        {
          title: "Before the search",
          lines: [
            "I'm going to search the vehicle. Step out for me and stand over by the curb.",
            "/me pulls on a pair of black nitrile gloves, snapping them at the wrists.",
            "/me opens the driver's door of the {vehicle} and takes a look over the interior before starting.",
          ],
        },
        {
          title: "Driver's area",
          lines: [
            "/me runs a hand over the driver's seat, checking the cushion and the gap by the center console.",
            "/me reaches under the driver's seat and feels along the floor and seat rails.",
            "/me goes through the driver's door pocket.",
            "/me flips down the sun visor and feels along the mirror cover.",
            "/me opens the center console and searches through the compartment.",
            "/me checks the cup holders and the area around the gear selector.",
          ],
        },
        {
          title: "Passenger side",
          lines: [
            "/me opens the glove box and searches through the papers and items inside.",
            "/me checks under the passenger seat and goes through the passenger door pocket.",
          ],
        },
        {
          title: "Rear seats",
          lines: [
            "/me searches the rear seats, lifting the cushions and checking behind the seat backs.",
            "/me checks the seat back pockets and both rear foot wells.",
          ],
        },
        {
          title: "Trunk",
          lines: [
            "/me walks to the rear of the {vehicle} and pops the trunk.",
            "/me searches through the trunk and lifts the floor panel to check the spare tire well.",
            "/do Would anything be found inside the {vehicle}?",
          ],
        },
        {
          title: "Evidence and wrap up",
          lines: [
            "/me places the item into a clear evidence bag and seals it.",
            "/me sets the evidence bag on the hood of the patrol car.",
            "/me shuts the trunk and closes up the doors of the {vehicle}.",
            "/me peels off the gloves and tosses them.",
            "Search is done. Thanks for your patience.",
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
