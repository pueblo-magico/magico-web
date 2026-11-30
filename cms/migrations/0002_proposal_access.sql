ALTER TABLE cms_entries ADD COLUMN proposal_access TEXT CHECK(proposal_access IS NULL OR json_valid(proposal_access));
