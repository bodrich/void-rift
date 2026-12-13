// One continuous flight per shot, with cuts on the two-second bar lines.
export const fps=30
export const shots=[
  ['atlas',0], ['ore',8], ['rift',16], ['ambush',24],
  ['platform',34], ['gate',42], ['solveig',52]
]
export const duration=60
export const cuts=[...shots.map(([,at])=>at),duration]
export const titleAt=56
