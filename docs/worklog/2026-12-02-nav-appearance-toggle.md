# Appearance button in bottom navigation

Added the existing appearance control to the shared bottom navigation bar. It uses the same saved
System, Light, and Dark preference as the Documents header control. The nav button has a 48-point
touch target and its own accessibility button role outside the tab list.

The tab-bar regression test changes Light to Dark and checks that the active tab stays selected.
