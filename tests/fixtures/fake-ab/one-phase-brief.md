# Build a one-screen bill splitter in one phase

A group of friends has a restaurant bill and wants to know how much each person should contribute. Build one local browser page with two inputs: the total in dollars and the number of people. Show the amount per person and any extra collected. The total already includes tax and tip.

For this benchmark, assume a meal for 1–12 people with a bill from $0.01 through $1,000.00. Accept totals in whole cents. Round each person's share up to a whole cent so the group can cover the bill. Extra collected is the sum of those shares minus the bill. Show both amounts to two decimal places. On invalid input, show which field needs correction and clear the old result. Correcting the input must restore the result.

Use one implementation phase. The page must work with a keyboard and at a narrow phone viewport. It needs no account, backend or external requests to calculate.

## Acceptance examples

| Bill | People | Expected result |
|---:|---:|---|
| $12.00 | 3 | $4.00 each and $0.00 extra |
| $10.00 | 3 | $3.34 each and $0.02 extra |
| $10.00 | 0, then 2 | Show a people error and clear the result, then show $5.00 each and $0.00 extra |
| $1,000.00 | 12 | $83.34 each and $0.08 extra |
| $1,000.01 | 12 | Show a bill error and clear the result |
| $0.01 | 1 | $0.01 each and $0.00 extra |
| $0.00 or $1.001 | 1 | Show a bill error and clear the result |
| $12.00 | 13 or 2.5 | Show a people error and clear the result |
