import mongoose from "mongoose";

// LINE group members (round LINE-02): the LINE users seen in the team's LINE group
// (LINE_TEST_GROUP_ID), so an account can be bound to one of them in Team Management →
// Accounts. ONE row per LINE user; written ONLY by lib/line/members.js, from the webhook:
// someone wrote in the group, or joined it. A person is unknown here until then.
// lineUserId: never sent to the browser and never logged in full; the UI refers to a row
// by its _id. displayName: the LINE profile name, fetched once; profileFetchedAt is set
// whether or not that worked, and a nameless row is tried again after 7 days.
// Rows stay when the person leaves the group. The binding itself is User.lineUserId.
const LineGroupMemberSchema = new mongoose.Schema(
  {
    lineUserId: { type: String, required: true, unique: true },
    displayName: { type: String, maxlength: 100, default: null },
    profileFetchedAt: { type: Date, default: null },
    firstSeenAt: { type: Date },
    lastSeenAt: { type: Date },
  },
  { collection: "line_group_members" }
);

const LineGroupMember = mongoose.models.LineGroupMember || mongoose.model("LineGroupMember", LineGroupMemberSchema);

export default LineGroupMember;
