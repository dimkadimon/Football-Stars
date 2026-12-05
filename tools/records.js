// Famous long-range goals with a distance. The key is the player's Wikipedia title.
// kind: 'record'   = measured by Guinness World Records
//       'reported' = a distance given by sports media (rounded to the yard)
//       'estimate' = rounded from the description of the goal ("from the halfway line")
module.exports = {
  source: 'https://www.guinnessworldrecords.com/news/2021/1/british-goalkeeper-tom-king-breaks-record-for-longest-football-goal-646285',
  longestGoals: {
    'Tom King (footballer, born 1995)': { m: 96.01, kind: 'record', note: 'Newport County v Cheltenham Town, 19 January 2021: the longest goal in a competitive match', source: 'https://www.guinnessworldrecords.com/news/2021/1/british-goalkeeper-tom-king-breaks-record-for-longest-football-goal-646285' },
    'Asmir Begović': { m: 91.9, kind: 'record', note: 'Stoke City v Southampton, 2 November 2013: the record before Tom King', source: 'https://www.guinnessworldrecords.com/news/2021/1/british-goalkeeper-tom-king-breaks-record-for-longest-football-goal-646285' },
    'Jone Samuelsen': { m: 58.13, kind: 'record', note: 'ODD v Tromsø, 25 September 2011: the longest headed goal', source: 'https://www.guinnessworldrecords.com/world-records/longest-headed-goal-scored-in-a-competitive-football-(soccer)-match' },
    'Harry Kane': { m: 54.86, kind: 'reported', note: 'Bayern Munich v Darmstadt, 19 November 2023: reported as a 60-yard shot', source: 'https://www.espn.com/soccer/story/_/id/38769941/' },
    'Wayne Rooney': { m: 53.95, kind: 'reported', note: 'Everton v West Ham, 29 November 2017: measured at 59 yards', source: 'https://www.espn.com/soccer/story/_/id/38769941/' },
    'Dejan Stanković': { m: 52, kind: 'estimate', note: 'Inter v Schalke 04, 5 April 2011: a volley from the halfway line', source: 'https://www.espn.com/soccer/story/_/id/38769941/' },
    'David Beckham': { m: 50, kind: 'estimate', note: 'Manchester United v Wimbledon, 17 August 1996: from just inside his own half', source: 'https://the18.com/soccer-entertainment/lists/longest-goals-all-time-football-soccer-history' }
  }
};
