// Built-in narrative wording for the Traffic Citation Generator.
// Admins can change any of these on #/admin/narratives (stored in the narrative_templates
// table); a template nobody has edited uses the text below.
//
// Keys are "<infraction>.<part>" (infraction keys match INFRACTION_META in citations/index.html):
//   primary          the opening of the narrative when this is the Primary Infraction
//   primaryLeniency  (speeding only) the opening when Leniency writes it down to IC 410
//   closing          the release sentence that ends the narrative when this is the Primary
//   secondary        the line added when this is the second infraction
//   additional       the line added when this is the third, fourth, fifth or sixth infraction
//   impounded / notImpounded  (no insurance only) added after its line, depending on the checkbox
//   general.suspension / general.impound  the License Suspended and Impounded checkbox lines
//
// Tokens are filled in by the generator: {time} {date} {vehicle} {plate} {name} {last} {last's}
// {street} {street1} {street2} {mph} {days} {connector}. {connector} only means something in
// "additional" lines: "Furthermore," for the 3rd infraction, then "On top of that,", "Beyond that,",
// and "Lastly," for the final one once there are two or more.
//
// After editing this file run `node tools/sync_narratives.mjs` so the copy inside
// citations/index.html (used if the API can't be reached) stays identical.

export const NARRATIVE_DEFAULTS = {
  "excessive-speeding.primary": "At approximately {time} hours on {date}, I clocked a {vehicle}, indexed \"{plate}\", operated by \"{name}\" at {mph} MPH on {street}. A traffic stop was conducted on the vehicle where the driver was identified. Subsequently, I issued {last} a citation for IC 411. Excessive Speeding.",
  "excessive-speeding.primaryLeniency": "At approximately {time} hours on {date}, I clocked a {vehicle}, indexed \"{plate}\", operated by \"{name}\" at {mph} MPH on {street}. A traffic stop was conducted on the vehicle where the driver was identified. Using my discretion, I opted to cite {last} for 410. Speeding as opposed to 411. Excessive Speeding due to their cooperation on-scene.",
  "excessive-speeding.closing": "After explaining the options and timeframe to resolve the ticket, {last} was released from the stop.",
  "excessive-speeding.secondary": "Additionally, I clocked {last} travelling at {mph} via my unit's speed radar, which resulted in me issuing a separate citation for 411. Excessive Speeding.",
  "excessive-speeding.additional": "{connector} my unit's speed radar clocked {last} travelling at {mph} MPH, so I issued a further citation for 411. Excessive Speeding.",

  "no-insurance.primary": "At approximately {time} hours on {date}, I was driving on {street}, behind a {vehicle}, indexed \"{plate}\". While behind the vehicle, my unit's ALPR system alerted to it being uninsured. Due to this, a traffic stop was conducted where the driver was identified as \"{name}\". Subsequently, I issued {last} a citation for 407. No Insurance.",
  "no-insurance.impounded": "{last's} vehicle was also impounded for one day due to the violation.",
  "no-insurance.notImpounded": "Using my discretion, I opted not to impound the vehicle for no insurance.",
  "no-insurance.closing": "After explaining the options and time frame to handle the ticket, {last} was released from the stop.",
  "no-insurance.secondary": "Additionally, I found {last's} vehicle to be uninsured at the time of the stop, which resulted in a separate citation for 407. No Insurance.",
  "no-insurance.additional": "{connector} a records check showed the vehicle was uninsured at the time of the stop, so {last} received another citation for 407. No Insurance.",

  "failure-to-yield.primary": "At approximately {time} hours on {date}, I observed a {vehicle}, indexed \"{plate}\", operated by \"{name}\", fail to yield at the intersection of {street1} and {street2}. Due to this, a traffic stop was conducted where the driver was identified as the defendant named in this report. Subsequently, I issued {last} a citation for 413. Failure to Yield at Intersection.",
  "failure-to-yield.closing": "After explaining the options and time frame to handle the ticket, {last} was released from the stop.",
  "failure-to-yield.secondary": "Additionally, I observed {last} fail to yield at the intersection of {street1} and {street2}, resulting in a separate citation for 413. Failure to Yield at Intersection.",
  "failure-to-yield.additional": "{connector} I watched {last} fail to yield at the intersection of {street1} and {street2}, and an additional citation was issued for 413. Failure to Yield at Intersection.",

  "failure-to-stop.primary": "At approximately {time} hours on {date}, I observed a {vehicle}, indexed \"{plate}\", operated by \"{name}\", fail to stop at a stop sign on {street}. Due to this, a traffic stop was conducted where the driver was identified as the defendant named in this report. Subsequently, I issued {last} a citation for 412. Failure to Yield/Stop to a Traffic Control Device.",
  "failure-to-stop.closing": "After explaining the options and time frame to handle the citation, {last} was released from the stop.",
  "failure-to-stop.secondary": "Additionally, I observed {last} fail to stop at a stop sign on {street}, which resulted in a separate citation for 412. Failure to Yield/Stop to a Traffic Control Device.",
  "failure-to-stop.additional": "{connector} {last} failed to come to a stop at a stop sign on {street}, so a further citation was issued for 412. Failure to Yield/Stop to a Traffic Control Device.",

  "tinted-windows.primary": "At approximately {time} hours on {date}, I conducted a traffic stop on a {vehicle}, indexed \"{plate}\", operated by \"{name}\", after observing that the vehicle had noticeably dark window tints. I made contact with the driver and identified them as the defendant named in this report. After measuring the vehicle's tints via my department-issued tint reader, I issued {last} a citation for 429. Tinted Windows.",
  "tinted-windows.closing": "After explaining the options and time frame to resolve the citation, {last} was released from the stop.",
  "tinted-windows.secondary": "Additionally, I observed that the vehicle had noticeably dark tints. I measured the vehicle's tints via my department-issued tint reader and issued {last} a separate citation for 429. Tinted Windows.",
  "tinted-windows.additional": "{connector} the vehicle's windows were noticeably dark. Once I had measured them with my department-issued tint reader, I issued {last} another citation for 429. Tinted Windows.",

  "one-way.primary": "At approximately {time} hours on {date}, I observed a {vehicle}, indexed \"{plate}\", operated by \"{name}\", travelling against the flow of one-way traffic on {street}. Due to this, a traffic stop was conducted where the driver was identified as the defendant named in this report. Subsequently, I issued {last} a citation for 424. Driving Against One-Way Traffic.",
  "one-way.closing": "After explaining the options and time frame to handle the citation, {last} was released from the stop.",
  "one-way.secondary": "Additionally, I observed {last} travelling against the flow of one-way traffic on {street}, which resulted in a separate citation for 424. Driving Against One-Way Traffic.",
  "one-way.additional": "{connector} {last} had been travelling against the flow of one-way traffic on {street}, which led to an additional citation for 424. Driving Against One-Way Traffic.",

  "lane-entry.primary": "At approximately {time} hours on {date}, I observed a {vehicle}, indexed \"{plate}\", operated by \"{name}\", make a turn into the incorrect lane on {street}. Due to this, a traffic stop was conducted where the driver was identified as the defendant named in this report. Subsequently, I issued {last} a citation for 417. Improper Lane Entry while Turning.",
  "lane-entry.closing": "After explaining the options and time frame to handle the citation, {last} was released from the stop.",
  "lane-entry.secondary": "Additionally, I observed {last} make a turn into the incorrect lane on {street}, which resulted in a separate citation for 417. Improper Lane Entry while Turning.",
  "lane-entry.additional": "{connector} I saw {last} turn into the incorrect lane on {street}, so I issued a further citation for 417. Improper Lane Entry while Turning.",

  "headlights.primary": "At approximately {time} hours on {date}, I observed {name} operating a {vehicle} on {street} without its headlights illuminated. I initiated a traffic stop on the vehicle and made contact with the driver. I advised the defendant of the reason for the stop and informed them that operating a motor vehicle without the required headlights illuminated is a violation of traffic regulations. The defendant was subsequently issued a citation for IC 421. Drive Without Headlights.",
  "headlights.closing": "",
  "headlights.secondary": "Additionally, {name} was also seen operating the vehicle without its headlights illuminated during nighttime hours and was also cited for IC 421. Drive Without Headlights.",
  "headlights.additional": "{connector} the vehicle was being driven without its headlights illuminated during nighttime hours, which resulted in another citation for IC 421. Drive Without Headlights.",

  "general.suspension": "{last's} license was also suspended for {days}.",
  "general.impound": "{last's} vehicle was impounded for {days} as well.",
};
