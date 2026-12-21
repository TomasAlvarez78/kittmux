# Spec Delta

## ADDED Requirements

### Requirement: Tab colours
In the Fancy style, each tab name SHALL be in its own colour, the open one bold and underlined in it, and while the panel has the keyboard its box SHALL take the open tab's colour. The Plain style SHALL keep its tabs as they were.

#### Scenario: Open a tab
- **WHEN** the Fancy style is on and the user opens Plan with the panel focused
- **THEN** "Plan" is bold and underlined in its colour, the other tab names show in their own colours, and the panel's box is in Plan's colour

#### Scenario: The panel without the keyboard
- **WHEN** the Fancy style is on and a session has the keyboard
- **THEN** the panel's box is grey, and the tab names keep their colours

Tested by: `test/ui/panel.test.js` "in the Fancy style, each tab has its colour, and the focused panel takes the open one's"; `test/ui/plain.test.js` "the Plain style looks as it always did"
