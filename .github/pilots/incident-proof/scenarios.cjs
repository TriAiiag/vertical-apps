const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require(path.join(process.env.PILOT_MODULES, 'typescript'));

function load(root, name, database) {
    const file = path.join(root, 'apps/os-gateway/src/features/checkout', name);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const exports = {};
    vm.runInNewContext(code, {
        exports, process, console: { error() {} },
        require(id) {
            if (id !== '@/lib/supabase') throw new Error('Unconfigured fixture dependency ' + id);
            return { getSupabaseServerAdmin: () => database };
        },
    }, { filename: file });
    return exports;
}

exports.pricing = async root => {
    const row = { id: 'pilot-item', price_per_unit: 10000, available_quantity: 50, unit: 'kg' };
    const table = {
        select() { return this; },
        in() { return { data: [row], error: null }; },
    };
    const { PriceResolver } = load(root, 'price-resolver.ts', { from: () => table });
    const result = await PriceResolver.resolvePrices(
        [{ id: row.id, name: 'Fixture item', quantity: 1, individualPrice: 10000, teamPrice: 7000 }],
        true,
    );
    return [result.orderItemsValidated[0].price_locked, result.serverComputedTotal];
};

exports.payment = async root => {
    let order;
    const database = {
        rpc(_name, payload) {
            order = {
                method: payload.p_payment_method ?? 'RAZORPAY',
                status: payload.p_payment_status ?? 'PENDING',
                retryKey: payload.p_idempotency_key ?? null,
            };
            return { data: 'fixture-order' };
        },
        from() {
            return { update: () => ({ eq: () => ({ error: { message: 'fixture update failed' } }) }) };
        },
    };
    const { OrderPersister } = load(root, 'order-persister.ts', database);
    const orderId = await OrderPersister.persistOrder({
        customerName: 'Fixture', customerPhone: '', customerAddress: 'Fixture address',
        totalAmount: 100, farmerTip: 0, razorpayOrderId: '', requestIp: '',
        items: [], clusterId: null, paymentMethod: 'COD', idempotencyKey: 'fixture-key',
    });
    return [orderId, order.method, order.status, order.retryKey];
};
