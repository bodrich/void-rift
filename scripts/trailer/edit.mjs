// One bar is two seconds. Cuts, sound cues and frame numbers share this clock.
export const fps=30
export const shots=[
  ['atlas',0], ['port',3.5], ['belt',7], ['ore',10],
  ['wreck',16], ['gravity',20], ['rift',23], ['spinner',26],
  ['flagship',30], ['ambush',34], ['shield',38], ['broadside',40.5],
  ['platform',44], ['breach',48], ['gate',51], ['solveig',54], ['cinnabar',56.5]
]
export const duration=60
export const cuts=[...shots.map(([,at])=>at),duration]
