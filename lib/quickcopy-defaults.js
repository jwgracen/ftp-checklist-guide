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
// A section can have when: "shirt" | "hoodie" | "pants" | "shorts" to show only for that
// Upper Body / Lower Body pick in the subject bar (Subject Search uses this).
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
      // Sections with "when" show only for the matching Upper Body / Lower Body pick.
      sections: [
        {
          title: "Upper body: shirt",
          when: "shirt",
          lines: [
            "/me runs his hands along {name}'s upper body, starting at the shoulders and working down the chest, sides and back. He feels around the shirt, giving the fabric an occasional squeeze and tug as he goes.",
            "/me lifts up the bottom of {name}'s shirt, exposing {his} waistband. He runs his hand all the way around it, feeling along the inside edge for any weapons.",
          ],
        },
        {
          title: "Upper body: hoodie",
          when: "hoodie",
          lines: [
            "/me runs his hands along {name}'s upper body, starting at the shoulders and working down the sleeves, chest and back. He feels around the hoodie, squeezing and tugging at the thicker fabric as he goes. He then checks inside the hood.",
            "/me sticks his hands inside the pockets of {name}'s hoodie, feeling around for any contents inside. He then pats down the outside of the pockets.",
            "/me lifts up the bottom of {name}'s hoodie, exposing {his} waistband. He runs his hand all the way around it, feeling along the inside edge for any weapons.",
          ],
        },
        {
          title: "Lower body: pants",
          when: "pants",
          lines: [
            "/me makes his way down to {name}'s lower body, sticking his hands into each of the front pants pockets. He feels around for any contents inside, then does the same with the back pockets.",
            "/me continues down {name}'s pants legs one at a time, squeezing the fabric from the thigh to the ankle. He gives each leg a good shake at the bottom, feeling for anything of interest.",
          ],
        },
        {
          title: "Lower body: shorts",
          when: "shorts",
          lines: [
            "/me makes his way down to {name}'s lower body, sticking his hands into each of the front shorts pockets. He feels around for any contents inside.",
            "/me continues down each leg of {name}'s shorts, squeezing the fabric down. He gives each side a good shake, feeling for anything of interest.",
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
          title: "Photograph",
          lines: [
            "/me picks up the camera from the counter and points it toward {name}. He takes a few pictures.",
          ],
        },
        {
          title: "Fingerprints",
          lines: [
            "/me powers on the fingerprint scanner and takes hold of {name}'s hand, bringing it up to the device. He places each finger onto the scanner one at a time, scanning them individually.",
          ],
        },
        {
          title: "DNA swab, part 1",
          lines: [
            "/me grabs a DNA kit from the table and rips open the packaging. He withdraws the swab from inside.",
          ],
        },
        {
          title: "DNA swab, part 2",
          lines: [
            "/me brings the swab up to {name}'s mouth and runs it along the inside of their cheek, collecting some saliva. He then places the swab into its baggie and seals it shut.",
          ],
        },
      ],
    },
  ],
};
