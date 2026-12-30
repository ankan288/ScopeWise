"""Browser inputs for a provider that omitted all suggestions."""
CASES = [
    ("Dental clinic website. Include an appointment enquiry form. No online payments.",
     "No online payments. Should visitors still be able to place orders?", "appointment enquiry form"),
    ("Restaurant website chai. Menu, address ar contact number lagbe. Taratari.",
     "What exact launch date, including the year, should we plan for?", "contact number"),
    ("রেস্তোরাঁর ওয়েবসাইট চাই। মেনু, ঠিকানা ও ফোন নম্বর লাগবে। পাঁচটি পেজ।",
     "You requested পাঁচটি পেজ. What are their names?", "ফোন নম্বর"),
]
