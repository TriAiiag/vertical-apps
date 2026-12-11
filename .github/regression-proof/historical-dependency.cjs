// A historical test must supply its own mock for live dependencies.
exports.getSupabaseServerAdmin = function getSupabaseServerAdmin() {
    throw new Error('The historical test must supply a fixture database');
};
